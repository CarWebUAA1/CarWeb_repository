import { BadRequestError } from "../errors/HttpError.js";
import { REQUIRED_DOCUMENTS, type DocumentType } from "../repositories/trade.repository.js";
import { TRADE_STATUSES, type Condition, type InspectionResult, type NewInspection } from "../repositories/tradeClosing.repository.js";
import type { PaymentMethod } from "../services/pricing.engine.js";
import { parsePaymentMethod, rejectUnknownFields } from "./purchaseRequest.js";

export const MAX_PRICE = 9_999_999_999.99; // DECIMAL(12,2)

function asObject(body: unknown): Record<string, unknown> {
  if (body === undefined || body === null) return {};
  if (typeof body !== "object" || Array.isArray(body)) throw new BadRequestError("The request body must be a JSON object");
  return body as Record<string, unknown>;
}

/** A positive amount with at most 2 decimals. */
export function parseAmount(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > MAX_PRICE) {
    throw new BadRequestError(`${field} must be a number greater than 0`);
  }
  if (Math.abs(Math.round(value * 100) - value * 100) > 1e-6) {
    throw new BadRequestError(`${field} must have at most 2 decimals`);
  }
  return Math.round(value * 100) / 100;
}

function parseText(value: unknown, field: string, min: number, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < min || text.length > max) {
    throw new BadRequestError(`${field} must have between ${min} and ${max} characters`);
  }
  return text;
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null || value === "") return null;
  return parseText(value, field, 1, max);
}

export interface RegisterInput {
  price: number;
  paymentMethod: PaymentMethod;
  paymentReference: string;
}

/** POST /trades/:id/register (US-17). */
export function parseRegister(body: unknown): RegisterInput {
  const data = asObject(body);
  rejectUnknownFields(data, ["price", "paymentMethod", "paymentReference"]);
  return {
    price: parseAmount(data["price"], "price"),
    paymentMethod: parsePaymentMethod(data["paymentMethod"]),
    paymentReference: parseText(data["paymentReference"], "paymentReference", 3, 100),
  };
}

/** POST /trades/:id/approve (US-19). salePrice is only required for a customer's car that goes on sale. */
export function parseApprove(body: unknown): { salePrice: number | null } {
  const data = asObject(body);
  rejectUnknownFields(data, ["salePrice"]);
  return { salePrice: data["salePrice"] === undefined || data["salePrice"] === null ? null : parseAmount(data["salePrice"], "salePrice") };
}

/** Reasons and comments of reject, return and cancel: 10 to 500 characters. */
export function parseReason(body: unknown, field: "reason" | "comments"): string {
  const data = asObject(body);
  rejectUnknownFields(data, [field]);
  return parseText(data[field], field, 10, 500);
}

/** GET /trades?status=&assignedToMe= */
export function parseTradeFilter(query: Record<string, unknown>): { status: string | null; assignedToMe: boolean } {
  rejectUnknownFields(query, ["status", "assignedToMe"]);
  const { status, assignedToMe } = query;
  if (status !== undefined && (typeof status !== "string" || !(TRADE_STATUSES as readonly string[]).includes(status))) {
    throw new BadRequestError(`status must be one of: ${TRADE_STATUSES.join(", ")}`);
  }
  if (assignedToMe !== undefined && assignedToMe !== "true" && assignedToMe !== "false") {
    throw new BadRequestError("assignedToMe must be true or false");
  }
  return { status: (status as string | undefined) ?? null, assignedToMe: assignedToMe === "true" };
}

// ------------------------------------------------------------ minimal flow 5

const CONDITIONS: Condition[] = ["Good", "Fair", "Poor"];
const RESULTS: InspectionResult[] = ["Fit for sale", "Needs repair", "Spare parts only"];
const DOCUMENT_TYPES = [...new Set(Object.values(REQUIRED_DOCUMENTS).flat())];
const DOCUMENT_STATUSES = ["Pending", "Received", "Rejected"] as const;

function oneOf<T extends string>(value: unknown, field: string, options: readonly T[]): T {
  if (typeof value !== "string" || !options.includes(value as T)) {
    throw new BadRequestError(`${field} must be one of: ${options.join(", ")}`);
  }
  return value as T;
}

/** POST /trades/:id/inspection */
export function parseInspection(body: unknown): NewInspection {
  const data = asObject(body);
  rejectUnknownFields(data, ["mechanicalCondition", "exteriorCondition", "interiorCondition", "faults", "damage", "observations", "result"]);
  return {
    mechanicalCondition: oneOf(data["mechanicalCondition"], "mechanicalCondition", CONDITIONS),
    exteriorCondition: oneOf(data["exteriorCondition"], "exteriorCondition", CONDITIONS),
    interiorCondition: oneOf(data["interiorCondition"], "interiorCondition", CONDITIONS),
    faults: optionalText(data["faults"], "faults", 2000),
    damage: optionalText(data["damage"], "damage", 2000),
    observations: optionalText(data["observations"], "observations", 2000),
    result: oneOf(data["result"], "result", RESULTS),
  };
}

/** PATCH /trades/:id/documents */
export function parseDocumentStatus(body: unknown): { documentType: DocumentType; status: (typeof DOCUMENT_STATUSES)[number] } {
  const data = asObject(body);
  rejectUnknownFields(data, ["documentType", "status"]);
  return {
    documentType: oneOf(data["documentType"], "documentType", DOCUMENT_TYPES),
    status: oneOf(data["status"], "status", DOCUMENT_STATUSES),
  };
}
