import { Router } from "express";
import { getDistrictSoilProfile } from "../../controllers/soil-profile.controller.js";

const router = Router();

router.get("/profile", getDistrictSoilProfile);

export default router;
