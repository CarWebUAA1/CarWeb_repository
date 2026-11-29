import { Router } from "express";
import type { TestDriveController } from "../controllers/testDrive.controller.js";
import { authenticateToken, requireStaff } from "../middlewares/auth.middleware.js";

// Employee routes (Manage test drive appointments): only logged-in employees and managers.
export function createTestDriveRouter(controller: TestDriveController): Router {
  const router = Router();
  router.use(authenticateToken, requireStaff);
  router.get("/", controller.listUpcoming);
  router.get("/pending-appointments", controller.listPendingAppointments);
  router.post("/", controller.schedule);
  return router;
}
