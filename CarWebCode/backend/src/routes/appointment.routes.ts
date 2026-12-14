import { Router } from "express";
import * as appointments from "../controllers/appointment.controller.js";
import { staffOnly } from "../middlewares/auth.middleware.js";
import * as rules from "../validators/appointment.validators.js";

const router = Router();

router.post("/", rules.createAppointmentRules, appointments.createAppointment);

// Staff
router.get("/", ...staffOnly, appointments.listAppointments);
router.patch("/:id/status", ...staffOnly, rules.statusRules, appointments.updateStatus);
router.patch("/:id/reschedule", ...staffOnly, rules.rescheduleRules, appointments.reschedule);

// Customer: every call proves ownership with the token of the "manage your appointment" link.
router.get("/:id/manage", rules.manageRules, appointments.getManaged);
router.patch("/:id/modify", rules.modifyRules, appointments.modify);
router.patch("/:id/cancel", rules.cancelRules, appointments.cancel);

export default router;
