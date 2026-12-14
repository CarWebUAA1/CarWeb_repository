import { Router } from "express";
import * as testDrives from "../controllers/testDrive.controller.js";
import { staffOnly } from "../middlewares/auth.middleware.js";
import { scheduleTestDriveRules } from "../validators/testDrive.validators.js";

// Manage test drive appointments: only logged-in employees and managers.
const router = Router();
router.use(...staffOnly);
router.get("/", testDrives.listUpcoming);
router.get("/pending-appointments", testDrives.listPendingAppointments);
router.post("/", scheduleTestDriveRules, testDrives.schedule);

export default router;
