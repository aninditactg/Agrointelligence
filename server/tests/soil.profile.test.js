import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../src/app.js";

async function withApp(callback) {
  const server = http.createServer(createApp());
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("public soil profile API returns modeled topsoil attributes with provenance", async () => {
  await withApp(async (base) => {
    for (const district of ["cumilla", "chattogram"]) {
      const response = await fetch(`${base}/api/v1/soil/profile?district=${district}`);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.success, true);
      assert.equal(body.data.districtCode, district);
      assert.equal(body.data.geographicLevel, "district_polygon_summary");
      assert.equal(body.data.source.dataset, "SoilGrids 2.0");
      assert.equal(body.data.source.license, "CC BY 4.0");
      assert.equal(body.data.source.spatialResolutionMeters, 250);
      assert.equal(body.data.source.depthIntervalCm, "0-5");
      assert.equal(body.data.attributes.phH2o.unit, "pH");
      assert.equal(body.data.attributes.soilOrganicCarbon.unit, "g/kg");
      assert.equal(body.data.attributes.clay.unit, "%");
      assert.equal(body.data.attributes.totalNitrogen.unit, "g/kg");
      for (const property of Object.values(body.data.attributes)) {
        assert.ok(Number.isFinite(property.value));
        assert.ok(property.validGridCells > 0);
        assert.equal(property.qualityStatus, "modeled_estimate");
      }
      assert.deepEqual(body.data.source.unavailableProperties, ["available phosphorus", "available potassium"]);
      assert.equal(body.meta.notAFieldMeasurement, true);
      assert.equal(body.meta.notAFertilizerRecommendation, true);
    }
  });
});

test("soil profile API rejects missing, repeated, unsupported, and invalid districts", async () => {
  await withApp(async (base) => {
    for (const query of ["", "?district=dhaka", "?district=cumilla&district=chattogram", "?district=cumilla&crop=rice"]) {
      const response = await fetch(`${base}/api/v1/soil/profile${query}`);
      assert.equal(response.status, 400, query);
      const body = await response.json();
      assert.equal(body.success, false);
      assert.ok(["VALIDATION_ERROR", "INVALID_DISTRICT"].includes(body.error.code));
    }
  });
});
