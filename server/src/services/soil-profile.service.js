import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataPath = path.resolve(__dirname, "../../data/soil/soilgrids_district_profiles.json");
let cached;

function loadData() {
  if (!cached) {
    const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
    if (data?.metadata?.dataset !== "SoilGrids 2.0" || !data.districts?.cumilla || !data.districts?.chattogram) {
      throw new Error("SoilGrids district profile reference is invalid.");
    }
    cached = data;
  }
  return cached;
}

export function getSoilProfile(districtCode) {
  const data = loadData();
  const profile = data.districts[districtCode];
  return {
    ...profile,
    source: {
      dataset: data.metadata.dataset,
      provider: data.metadata.provider,
      sourceUrl: data.metadata.sourceUrl,
      license: data.metadata.license,
      attribution: data.metadata.attribution,
      retrievedDate: data.metadata.retrievedDate,
      temporalType: data.metadata.temporalType,
      spatialResolutionMeters: data.metadata.spatialResolutionMeters,
      depthIntervalCm: data.metadata.depthIntervalCm,
      statistic: data.metadata.statistic,
      properties: data.metadata.properties,
      unavailableProperties: data.metadata.unavailableProperties,
      limitations: data.metadata.limitations,
      boundarySource: data.metadata.boundarySource,
    },
  };
}
