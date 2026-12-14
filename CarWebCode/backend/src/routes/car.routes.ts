import { Router } from "express";
import * as cars from "../controllers/car.controller.js";
import { managerOnly } from "../middlewares/auth.middleware.js";
import * as rules from "../validators/car.validators.js";

const router = Router();

// Inventory (RegisterAndUpdateInventory): managers only. Before /:id so its fixed paths match first.
router.get("/getAllCars", ...managerOnly, rules.inventoryListRules, cars.listInventory);
router.post("/createCar", ...managerOnly, rules.createCarRules, cars.createCar);
router.put("/updateCar/:id", ...managerOnly, rules.updateCarRules, cars.updateCar);
router.patch("/updatePrice/:id", ...managerOnly, rules.updatePriceRules, cars.updatePrice);
router.delete("/deleteCar/:id", ...managerOnly, rules.carIdRules, cars.deleteCar);

// Public catalog: it can be browsed without logging in (US-03).
router.get("/", rules.catalogRules, cars.listCatalog);
router.get("/:id", rules.carIdRules, cars.getCatalogCar);

export default router;
