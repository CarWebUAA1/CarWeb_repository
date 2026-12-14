import { Router } from "express";
import * as managerData from "../controllers/managerData.controller.js";
import { managerOnly } from "../middlewares/auth.middleware.js";
import appointmentRoutes from "./appointment.routes.js";
import carRoutes from "./car.routes.js";
import sparePartRoutes from "./sparePart.routes.js";
import testDriveRoutes from "./testDrive.routes.js";
import tradeRoutes from "./trade.routes.js";
import userRoutes from "./user.routes.js";

const router = Router();

// Mounted first: GET /cars/:id/quote must not be taken by the catalog's GET /cars/:id.
router.use(tradeRoutes);
router.use("/cars", carRoutes);
router.use("/users", userRoutes);
router.use("/appointments", appointmentRoutes);
router.use("/test-drives", testDriveRoutes);
router.use("/spare-parts", sparePartRoutes);
router.get("/manager/data/:table", ...managerOnly, managerData.list);

export default router;
