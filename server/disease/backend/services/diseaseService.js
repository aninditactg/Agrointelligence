/**
 * Crop Disease Detection service — genuine ONNX + scikit-learn inference.
 *
 * Runs a long-lived Python worker that loads the frozen EfficientNet-B0 ONNX
 * backbone and 10-class classifier once, then answers line-delimited JSON
 * requests over stdin/stdout. No fabricated predictions or fallback scores.
 */

import fs from "node:fs/promises";
import fss from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import readline from "node:readline";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DISEASE_ROOT = path.resolve(here, "../..");
export const CROPS = ["Rice", "Tomato", "Potato", "Maize", "Chili"];
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

const kb = JSON.parse(fss.readFileSync(path.join(DISEASE_ROOT, "knowledge_base/diseases.json"), "utf-8"));
let metrics = null;
try {
  metrics = JSON.parse(fss.readFileSync(path.join(DISEASE_ROOT, "evaluation/metrics.json"), "utf-8"));
} catch { /* evaluation file optional */ }

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const modelDir = () => process.env.DISEASE_MODEL_DIR || path.join(DISEASE_ROOT, "models");

/** Magic-byte validation for JPEG, PNG and WebP (never trusts MIME headers alone). */
export function isImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = buffer.subarray(0, 4).toString("ascii") === "RIFF"
    && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  return jpeg || png || webp;
}

export function normalizeCrop(raw) {
  if (typeof raw !== "string") return null;
  const match = CROPS.find((c) => c.toLowerCase() === raw.trim().toLowerCase());
  return match || null;
}

export function modelInfo() {
  try {
    const dir = modelDir();
    for (const f of ["backbone.onnx", "classifier.joblib", "metadata.json"]) {
      fss.accessSync(path.join(dir, f));
    }
    const meta = JSON.parse(fss.readFileSync(path.join(dir, "metadata.json"), "utf-8"));
    return {
      available: true,
      ...meta,
      evaluation: metrics ? {
        accuracy: metrics.accuracy,
        accuracy_ci95: metrics.accuracy_ci95,
        macro_precision: metrics.macro_precision,
        macro_recall: metrics.macro_recall,
        macro_f1: metrics.macro_f1,
        selected: metrics.selected,
        model_mb: metrics.model_mb,
        note: metrics.note,
      } : null,
    };
  } catch {
    return { available: false, classes: [], crops: [] };
  }
}

export const classes = () => modelInfo().classes || [];

let worker = null;
let seq = 0;
const pending = new Map();
const MAX_CONCURRENT = 8;

function pythonCandidates() {
  const defaults = process.platform === "win32" ? ["python", "python3"] : ["python3", "python"];
  return [...new Set([process.env.PYTHON_BIN, ...defaults].filter(Boolean))];
}

function startWorker() {
  const candidates = pythonCandidates();
  let attempt = 0;

  const launch = () => {
    const bin = candidates[attempt];
    const w = spawn(bin, [path.join(here, "../inference/worker.py"), modelDir()], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });
    let ready = false;

    const die = (reason) => {
      if (worker === w) worker = null;
      if (!ready && attempt + 1 < candidates.length) {
        attempt += 1;
        launch();
        return;
      }
      for (const p of pending.values()) {
        p.reject(new ApiError(503, "INFERENCE_UNAVAILABLE", reason || "Inference worker stopped"));
      }
      pending.clear();
    };

    w.on("error", (err) => {
      if ((err.code === "ENOENT" || err.code === "EINVAL") && attempt + 1 < candidates.length) {
        die(err.message);
      } else {
        die("Python inference runtime is not available");
      }
    });
    w.on("exit", () => die());
    w.stdin.on("error", () => {});
    w.stderr.on("data", (chunk) => {
      const msg = String(chunk).trim();
      if (msg && !/Microsoft Store|App execution aliases/i.test(msg)) {
        console.error("[disease-worker]", msg.slice(0, 500));
      }
    });
    readline.createInterface({ input: w.stdout }).on("line", (line) => {
      try {
        const r = JSON.parse(line);
        ready = true;
        const entry = pending.get(r.id);
        if (entry) {
          pending.delete(r.id);
          entry.resolve(r);
        }
      } catch { /* ignore non-JSON output */ }
    });
    return w;
  };

  worker = launch();
  return worker;
}

function runWorker(file, crop) {
  if (pending.size >= MAX_CONCURRENT) {
    return Promise.reject(new ApiError(503, "BUSY", "Scanner is busy, please try again"));
  }
  const w = worker || startWorker();
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const entry = pending.get(id);
      if (entry) {
        pending.delete(id);
        entry.reject(new ApiError(504, "INFERENCE_TIMEOUT", "Analysis timed out"));
      }
      if (worker === w) {
        worker.kill();
        worker = null;
      }
    }, 60000);
    pending.set(id, {
      resolve: (r) => { clearTimeout(timer); resolve(r); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
    try {
      w.stdin.write(JSON.stringify({ id, path: file, crop }) + "\n");
    } catch {
      clearTimeout(timer);
      pending.delete(id);
      reject(new ApiError(503, "INFERENCE_UNAVAILABLE", "Inference worker is not ready"));
    }
  });
}

export async function predict(file, rawCrop, run = runWorker) {
  const crop = normalizeCrop(rawCrop);
  if (!crop) throw new ApiError(400, "UNSUPPORTED_CROP", "Choose Rice, Tomato, Potato, Maize or Chili");
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new ApiError(400, "NO_IMAGE", "Attach a leaf image");
  }
  if (file.buffer.length > MAX_FILE_BYTES) {
    throw new ApiError(413, "FILE_TOO_LARGE", "Image must be under 8 MB");
  }
  if (!isImage(file.buffer)) {
    throw new ApiError(415, "INVALID_FILE", "Use a valid JPEG, PNG or WebP image");
  }

  const model = modelInfo();
  if (!model.available) {
    throw new ApiError(503, "MODEL_MISSING", "Crop disease model is not installed on this server");
  }
  if (!model.crops.includes(crop)) {
    throw new ApiError(422, "CROP_NOT_TRAINED", "This crop is not supported by the current model");
  }

  const tmp = path.join(os.tmpdir(), `agro-disease-${crypto.randomUUID()}`);
  await fs.writeFile(tmp, file.buffer, { mode: 0o600 });
  try {
    const { id, error, ...result } = await run(tmp, crop);
    if (error) throw new ApiError(415, "BAD_IMAGE", "Could not decode this image");
    const label = result.label || null;
    return {
      status: result.status || "uncertain",
      crop,
      label,
      disease: label ? label.split("___")[1] || null : null,
      healthy: label ? Boolean(result.healthy) : null,
      score: result.score ?? null,
      scoreType: result.score_type || model.score_type || null,
      margin: result.margin ?? null,
      scores: result.scores || null,
      reasons: result.reason ? [result.reason] : [],
      latencyMs: result.latency_ms ?? null,
      modelVersion: `${model.backbone} + ${model.classifier}`,
      info: label && result.status === "ok" ? kb[label] || null : null,
    };
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

export function close() {
  if (worker) {
    worker.kill();
    worker = null;
  }
}
