import { body, header } from "express-validator";
import { validate } from "../middlewares/validate.js";
import { APPOINTMENT_TYPES, STATUS_ACTIONS } from "../models/appointment.model.js";
import { appointmentDatetime, confirmed, email, idParam, oneOf, optionalText, phone, requiredText, token } from "./common.js";

const contact = [requiredText("clientName"), phone("clientPhone"), email("clientEmail")];
const manageToken = token(header("X-Manage-Token"));

export const createAppointmentRules = [
  ...contact,
  oneOf("appointmentType", APPOINTMENT_TYPES),
  // A sale evaluation is about the customer's own car, which is not in the inventory yet.
  body("carId")
    .if((value, { req }) => req.body?.appointmentType !== "Sale evaluation" || (value !== undefined && value !== null && value !== ""))
    .isInt({ gt: 0 }).withMessage("carId must be a positive integer").toInt(),
  appointmentDatetime("appointmentDatetime"),
  validate,
];

export const statusRules = [idParam("appointment id"), oneOf("status", STATUS_ACTIONS), optionalText("reason"), validate];
export const rescheduleRules = [idParam("appointment id"), appointmentDatetime("appointmentDatetime"), validate];

// Customer side: the token of the link proves the appointment is theirs.
export const manageRules = [idParam(), manageToken, validate];
export const modifyRules = [idParam(), token(), appointmentDatetime("newDatetime"), validate];
export const cancelRules = [idParam(), token(), confirmed, optionalText("reason"), validate];
export const requestRules = manageRules;
export const cancelRequestRules = [idParam("appointment id"), token(), confirmed, validate];

export { contact };
