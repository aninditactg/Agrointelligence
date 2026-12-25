/** Crop Disease Detection routes — mounted at /api/v1/disease */

import { Router } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";

import { optionalAuthenticate } from "../../../src/middleware/auth.middleware.js";
import { env } from "../../../src/config/env.config.js";
import { errorResponse, successResponse } from "../../../src/utils/response.js";
import {
  ApiError,
  MAX_FILE_BYTES,
  classes,
  modelInfo,
  predict,
} from "../services/diseaseService.js";
import { advise } from "../services/advisory.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 4 },
}).single("image");

const predictLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.nodeEnv === "test",
  message: {
    success: false,
    error: { code: "TOO_MANY_REQUESTS", message: "Too many crop scans. Please try again shortly." },
  },
});

router.get("/classes", (_req, res) => {
  return successResponse(res, 200, {
    crops: modelInfo().crops || [],
    classes: classes(),
  });
});

router.get("/model-info", (_req, res) => {
  return successResponse(res, 200, modelInfo());
});

router.post("/predict", optionalAuthenticate, predictLimiter, (req, res) => {
  upload(req, res, async (err) => {
    try {
      if (err) {
        const code = err.code === "LIMIT_FILE_SIZE" ? "FILE_TOO_LARGE" : "INVALID_UPLOAD";
        const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        const message = err.code === "LIMIT_FILE_SIZE"
          ? "Image must be under 8 MB"
          : "Invalid image upload (use the 'image' field)";
        return errorResponse(res, status, message, code);
      }
      const result = await predict(req.file, req.body?.crop);
      const advisory = await advise(result, req.body?.lang || req.query?.lang || "en");
      return successResponse(res, 200, { ...result, advisory });
    } catch (e) {
      if (e instanceof ApiError) {
        return errorResponse(res, e.status, e.message, e.code);
      }
      console.error("[disease/predict]", e);
      return errorResponse(res, 500, "Crop health analysis failed", "INFERENCE_FAILED");
    }
  });
});

export default router;
