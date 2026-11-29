import { BadRequestError } from "../errors/HttpError.js";
import { PAYMENT_METHODS, type PaymentMethod } from "../services/pricing.engine.js";
import { parseDatetime, parseId } from "./appointment.js";

export interface PurchaseRequestInput {
  carId: number;
  paymentMethod: PaymentMethod;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  appointmentDatetime: string;
}

const PURCHASE_FIELDS = ["carId", "paymentMethod", "clientName", "clientPhone", "clientEmail", "appointmentDatetime"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Rejects any field that is not expected. The price is always calculated by the server,
 * so a request that sends `price`, `finalPrice` or anything else gets a 400 instead of
 * being silently accepted.
 */
export function rejectUnknownFields(data: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(data).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new BadRequestError(`These fields are not allowed: ${unknown.join(", ")}`);
  }
}

export function parsePaymentMethod(value: unknown): PaymentMethod {
  if (typeof value !== "string" || !PAYMENT_METHODS.includes(value as PaymentMethod)) {
    throw new BadRequestError(`paymentMethod must be one of: ${PAYMENT_METHODS.join(", ")}`);
  }
  return value as PaymentMethod;
}

/** Name, phone and email of a customer (customers have no account). */
export function parseContact(data: Record<string, unknown>): Pick<PurchaseRequestInput, "clientName" | "clientPhone" | "clientEmail"> {
  const clientName = typeof data["clientName"] === "string" ? data["clientName"].trim() : "";
  const clientPhone = typeof data["clientPhone"] === "string" ? data["clientPhone"].trim() : "";
  const clientEmail = typeof data["clientEmail"] === "string" ? data["clientEmail"].trim() : "";

  if (clientName.length < 2 || clientName.length > 100) {
    throw new BadRequestError("clientName must have between 2 and 100 characters");
  }
  // Spaces, dashes, parentheses and a leading + are allowed; 10 to 15 digits.
  const digits = clientPhone.replace(/[\s\-()]/g, "").replace(/^\+/, "");
  if (!/^\d{10,15}$/.test(digits)) {
    throw new BadRequestError("clientPhone must have between 10 and 15 digits");
  }
  if (clientEmail.length > 255 || !EMAIL.test(clientEmail)) {
    throw new BadRequestError("clientEmail must be a valid email address");
  }
  return { clientName, clientPhone, clientEmail };
}

/** POST /purchase-requests (US-09). */
export function parsePurchaseRequest(body: unknown): PurchaseRequestInput {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new BadRequestError("The request body must be a JSON object");
  }
  const data = body as Record<string, unknown>;
  rejectUnknownFields(data, PURCHASE_FIELDS);

  return {
    carId: parseId(data["carId"], "carId"),
    paymentMethod: parsePaymentMethod(data["paymentMethod"]),
    ...parseContact(data),
    appointmentDatetime: parseDatetime(data["appointmentDatetime"], "appointmentDatetime"),
  };
}
