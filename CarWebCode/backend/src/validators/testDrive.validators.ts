import { validate } from "../middlewares/validate.js";
import { datetime, id } from "./common.js";

export const scheduleTestDriveRules = [
  id("appointmentId"),
  id("carId"),
  datetime("scheduleStart"),
  // Same fixed format, so comparing the strings compares the datetimes.
  datetime("scheduleEnd").bail().custom((end: string, { req }) => end > String(req.body.scheduleStart))
    .withMessage("scheduleEnd must be after scheduleStart"),
  validate,
];

