/**
 * Genuine model inference + API contract tests for /api/v1/disease.
 * Run: node --test server/disease/backend/tests/service.test.js
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

import {
  CROPS,
  MAX_FILE_BYTES,
  ApiError,
  classes,
  close,
  modelInfo,
  predict,
} from "../services/diseaseService.js";
import { advise } from "../services/advisory.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const datasetDir = path.join(root, "datasets/crop_disease_100");
const metrics = JSON.parse(fs.readFileSync(path.join(root, "server/disease/evaluation/metrics.json"), "utf-8"));
const kb = JSON.parse(fs.readFileSync(path.join(root, "server/disease/knowledge_base/diseases.json"), "utf-8"));

const file = (rel) => ({ buffer: fs.readFileSync(path.join(datasetDir, rel)) });
const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0, 1]);
const jpg = { buffer: jpegHeader };
const code = (c) => (e) => e instanceof ApiError && e.code === c;

test.after(close);

test("model artifacts are genuine and load", () => {
  const info = modelInfo();
  assert.equal(info.available, true);
  assert.equal(info.classes.length, 10);
  assert.deepEqual(info.crops, ["Chili", "Maize", "Potato", "Rice", "Tomato"]);
  assert.equal(info.backbone, "efficientnet_b0");
  assert.equal(classes().length, 10);
});

test("REAL: held-out inference on all 10 classes (20 test images, 4 concurrent)", async () => {
  assert.equal(metrics.test_files.length, 20);
  const out = [];
  for (let i = 0; i < metrics.test_files.length; i += 4) {
    const batch = await Promise.all(metrics.test_files.slice(i, i + 4).map((rel) => {
      const crop = rel.split("/")[0].split("_")[0];
      return predict(file(rel), crop[0].toUpperCase() + crop.slice(1));
    }));
    out.push(...batch);
  }
  assert.equal(new Set(out.map((r) => r.label)).size, 10, "all 10 classes predicted at least once");
  for (let i = 0; i < out.length; i++) {
    const r = out[i];
    const expected = metrics.test_true[i];
    assert.ok(["ok", "uncertain", "crop_mismatch", "unsupported", "poor_quality"].includes(r.status));
    assert.ok(typeof r.score === "number" && r.score >= 0 && r.score <= 1);
    assert.ok(typeof r.margin === "number");
    assert.ok(r.scores && Object.keys(r.scores).length === 10);
    assert.equal(r.scoreType, "knn_nearest_cosine_similarity");
    assert.equal(r.modelVersion, "efficientnet_b0 + knn k=1");
    assert.equal(r.crop, metrics.test_files[i].split("/")[0].split("_")[0].replace(/^./, (c) => c.toUpperCase()));
    if (r.status === "ok") {
      assert.equal(r.label, expected);
      assert.equal(r.healthy, expected.endsWith("healthy"));
      assert.ok(kb[r.label], "knowledge base entry present");
    }
  }
});

test("REAL: crop mismatch is detected, never relabelled", async () => {
  const r = await predict(file(metrics.test_files.find((f) => f.startsWith("maize_common_rust/"))), "Tomato");
  assert.equal(r.status, "crop_mismatch");
  assert.equal(r.label, "Maize___common_rust");
  assert.equal(r.info, null);
});

test("REAL: corrupt JPEG is rejected with BAD_IMAGE", async () => {
  await assert.rejects(predict(jpg, "Tomato"), code("BAD_IMAGE"));
});

test("validation: unsupported crop, invalid file, oversized file, missing file", async () => {
  await assert.rejects(predict(jpg, "Mango"), code("UNSUPPORTED_CROP"));
  await assert.rejects(predict(jpg, ""), code("UNSUPPORTED_CROP"));
  await assert.rejects(predict({ buffer: Buffer.from("not an image") }, "Tomato"), code("INVALID_FILE"));
  await assert.rejects(predict({ buffer: Buffer.alloc(MAX_FILE_BYTES + 1) }, "Tomato"), code("FILE_TOO_LARGE"));
  await assert.rejects(predict(null, "Tomato"), code("NO_IMAGE"));
});

test("uncertain result carries genuine scores but no advisory facts", async () => {
  const r = await predict(jpg, "Tomato", async () => ({
    status: "uncertain", label: "Tomato___healthy", score: 0.34, margin: 0.01,
    scores: { "Tomato___healthy": 0.34 }, score_type: "knn_nearest_cosine_similarity",
  }));
  assert.equal(r.status, "uncertain");
  assert.equal(r.score, 0.34);
  assert.equal(r.info, null);
});

test("advisory: Gemini explains verified facts and falls back deterministically", async () => {
  const info = kb["Tomato___early_blight"];
  const gemini = await advise({ status: "ok", info }, "bn", async () => "বলয়যুক্ত বাদামী দাগ দেখা যায়।");
  assert.equal(gemini.source, "gemini");
  assert.equal(gemini.language, "bn");
  const fallbackBn = await advise({ status: "ok", info }, "bn", async () => { throw new Error("offline"); });
  assert.equal(fallbackBn.source, "knowledge_base");
  assert.ok(fallbackBn.text.includes("বলয়যুক্ত"));
  const fallbackEn = await advise({ status: "ok", info }, "en", async () => { throw new Error("offline"); });
  assert.equal(fallbackEn.source, "knowledge_base");
  assert.ok(fallbackEn.text.includes("Brown spots"));
  const none = await advise({ status: "uncertain", info: null }, "en", async () => "should not be called");
  assert.equal(none.source, "none");
  assert.equal(none.text, null);
});

test("missing model returns structured MODEL_MISSING", async () => {
  const prev = process.env.DISEASE_MODEL_DIR;
  process.env.DISEASE_MODEL_DIR = os.tmpdir();
  try {
    await assert.rejects(predict(jpg, "Tomato"), code("MODEL_MISSING"));
    assert.equal(modelInfo().available, false);
  } finally {
    if (prev === undefined) delete process.env.DISEASE_MODEL_DIR;
    else process.env.DISEASE_MODEL_DIR = prev;
  }
});

test("EXPRESS: /api/v1/disease routes respond with the shared API envelope", async () => {
  const { createApp } = await import("../../../src/app.js");
  const server = createApp().listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api/v1/disease`;
  try {
    const classesRes = await fetch(`${base}/classes`);
    const classesJson = await classesRes.json();
    assert.equal(classesRes.status, 200);
    assert.equal(classesJson.success, true);
    assert.equal(classesJson.data.classes.length, 10);

    const infoRes = await fetch(`${base}/model-info`);
    const infoJson = await infoRes.json();
    assert.equal(infoRes.status, 200);
    assert.equal(infoJson.data.available, true);

    const form = new FormData();
    form.append("crop", "Rice");
    form.append("lang", "en");
    form.append("image", new Blob([fs.readFileSync(path.join(datasetDir, "rice_healthy/rice_healthy_05.jpg"))], { type: "image/jpeg" }), "leaf.jpg");
    const predRes = await fetch(`${base}/predict`, { method: "POST", body: form });
    const predJson = await predRes.json();
    assert.equal(predRes.status, 200);
    assert.equal(predJson.success, true);
    assert.equal(predJson.data.crop, "Rice");
    assert.equal(typeof predJson.data.score, "number");
    assert.equal(predJson.data.advisory.language, "en");

    const badForm = new FormData();
    badForm.append("crop", "Mango");
    badForm.append("image", new Blob([jpegHeader], { type: "image/jpeg" }), "leaf.jpg");
    const badRes = await fetch(`${base}/predict`, { method: "POST", body: badForm });
    const badJson = await badRes.json();
    assert.equal(badRes.status, 400);
    assert.equal(badJson.success, false);
    assert.equal(badJson.error.code, "UNSUPPORTED_CROP");

    const bigForm = new FormData();
    bigForm.append("crop", "Rice");
    bigForm.append("image", new Blob([Buffer.alloc(MAX_FILE_BYTES + 1)], { type: "image/jpeg" }), "big.jpg");
    const bigRes = await fetch(`${base}/predict`, { method: "POST", body: bigForm });
    const bigJson = await bigRes.json();
    assert.equal(bigRes.status, 413);
    assert.equal(bigJson.error.code, "FILE_TOO_LARGE");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
