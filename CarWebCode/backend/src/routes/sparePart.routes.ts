import { Router } from "express";
import * as spareParts from "../controllers/sparePart.controller.js";
import { managerOnly, staffOnly } from "../middlewares/auth.middleware.js";
import * as rules from "../validators/sparePart.validators.js";

const router = Router();

router.get("/", rules.listSparePartsRules, spareParts.list);
router.get("/:id", rules.sparePartIdRules, spareParts.getById);
router.post("/", ...managerOnly, rules.createSparePartRules, spareParts.create);
router.post("/:id/stock-movements", ...staffOnly, rules.stockMovementRules, spareParts.createStockMovement);

export default router;
