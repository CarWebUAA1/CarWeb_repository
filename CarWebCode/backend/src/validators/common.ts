import { body, param, query, type ValidationChain } from "express-validator";
import { isBusinessHour } from "../utils/schedule.js";

const DATETIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

/** "YYYY-MM-DD HH:MM[:SS]" (or with a T) that exists in the calendar -> "YYYY-MM-DD HH:MM:SS", else null. */
function normalizeDatetime(value: unknown): string | null {
  const match = typeof value === "string" ? DATETIME.exec(value.trim()) : null;
  if (!match) return null;
  const [, y, mo, d, h, mi, s = "00"] = match;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  // Rejects impossible dates like 2026-02-30 or 25:00 (Date rolls them over).
  const exists = date.getFullYear() === Number(y) && date.getMonth() === Number(mo) - 1 && date.getDate() === Number(d)
    && date.getHours() === Number(h) && date.getMinutes() === Number(mi);
  return exists ? `${y}-${mo}-${d} ${h}:${mi}:${s}` : null;
}

/** A positive integer id, in the body, the path or the query string. */
export const id = (field: string, location: typeof body = body) =>
  location(field).isInt({ gt: 0 }).withMessage(`${field} must be a positive integer`).toInt();

export const idParam = (label = "id") => param("id").isInt({ gt: 0 }).withMessage(`${label} must be a positive integer`).toInt();

/** Optional page of a paginated list (default 1). */
export const page = query("page").optional().isInt({ gt: 0 }).withMessage("page must be a positive integer").toInt();

export const requiredText = (field: string, chain: ValidationChain = body(field)) =>
  chain.isString().withMessage(`${field} is required`).bail().trim().notEmpty().withMessage(`${field} is required`);

/** Missing, null or blank -> left out of matchedData (the services use null). */
export const optionalText = (field: string, chain: ValidationChain = body(field)) =>
  chain.optional({ values: "falsy" }).isString().withMessage(`${field} must be text`).trim();

export const oneOf = (field: string, options: readonly string[], chain: ValidationChain = body(field)) =>
  chain.isIn(options).withMessage(`${field} must be one of: ${options.join(", ")}`);

export const amount = (field: string, chain: ValidationChain = body(field)) =>
  chain.isFloat({ gt: 0 }).withMessage(`${field} must be a number greater than 0`).toFloat();

export const email = (field: string) =>
  body(field).isString().trim().isEmail().withMessage(`${field} must be a valid email address`);

export const phone = (field: string) =>
  body(field).isString().trim().matches(/^[0-9+\-()\s]{7,15}$/).withMessage(`${field} must be a valid phone number`);

/** The token of the customer's "manage your appointment" link. */
export const token = (chain: ValidationChain = body("token")) =>
  chain.isString().withMessage("token is required").bail().trim().notEmpty().withMessage("token is required");

/** `confirm: true`, required to cancel. */
export const confirmed = body("confirm").custom((value) => value === true).withMessage("The cancellation must be confirmed");

/** A real date and time; normalized to "YYYY-MM-DD HH:MM:SS". */
export const datetime = (field: string) =>
  body(field)
    .custom((value) => normalizeDatetime(value) !== null).withMessage(`${field} must be a valid datetime like 2026-11-20 16:00`)
    .bail()
    .customSanitizer(normalizeDatetime);

/** An appointment time: in the future, within the next 30 days and inside business hours. */
export const appointmentDatetime = (field: string) =>
  datetime(field).bail().custom((value: string) => {
    const date = new Date(value.replace(" ", "T"));
    const maxDate = new Date();
    maxDate.setDate(maxDate.getDate() + 30);
    if (date <= new Date()) throw new Error(`${field} must be a future date and time`);
    if (date > maxDate) throw new Error(`${field} must be within the next 30 days`);
    if (!isBusinessHour(date)) {
      throw new Error("Appointments are Monday to Friday from 9:00 AM to 5:00 PM and Saturday from 9:00 AM to 3:00 PM");
    }
    return true;
  });
