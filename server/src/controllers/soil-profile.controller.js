import { getSoilProfile } from "../services/soil-profile.service.js";
import { errorResponse, successResponse } from "../utils/response.js";

const SUPPORTED_DISTRICTS = new Set(["cumilla", "chattogram"]);

export function getDistrictSoilProfile(req, res, next) {
  try {
    const query = req.query || {};
    const unsupported = Object.keys(query).filter((key) => key !== "district");
    if (unsupported.length) {
      return errorResponse(res, 400, "Unsupported soil profile query parameter.", "VALIDATION_ERROR", { unsupported });
    }
    if (typeof query.district !== "string" || query.district.trim().length > 80) {
      return errorResponse(res, 400, "A single supported district is required.", "VALIDATION_ERROR");
    }
    const district = query.district.trim().toLocaleLowerCase("en");
    if (!SUPPORTED_DISTRICTS.has(district)) {
      return errorResponse(res, 400, "Soil profile is currently available for Cumilla and Chattogram only.", "INVALID_DISTRICT");
    }
    const data = getSoilProfile(district);
    return successResponse(res, 200, data, {
      dataset: data.source.dataset,
      license: data.source.license,
      qualityStatus: "modeled_estimate",
      geographicLevel: data.geographicLevel,
      notAFieldMeasurement: true,
      notAFertilizerRecommendation: true,
    });
  } catch (error) {
    return next(error);
  }
}
