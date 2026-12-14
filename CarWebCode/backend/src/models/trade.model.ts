// Trades (purchases and sales), their prices and paperwork
// (sql/schema.sql: trades, price_breakdowns, documents, inspections, contracts, receipts).
import type { Condition } from "./car.model.js";

export const TRADE_STATUSES = ["In progress", "Pending approval", "Completed", "Rejected", "Cancelled"] as const;
export const PAYMENT_METHODS = ["Cash", "Bank transfer", "Financing"] as const;
export const INSPECTION_RESULTS = ["Fit for sale", "Needs repair", "Spare parts only"] as const;
export const DOCUMENT_STATUSES = ["Pending", "Received", "Rejected"] as const;
/** The dealership does not buy cheaper cars online (US-10). */
export const MIN_SALE_PRICE = 20_000;

export type TradeType = "Purchase" | "Sale";
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type DocumentType = "Official ID" | "Proof of address" | "Invoice or title" | "Registration card" | "No-debt proof";
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/** D6: documents the customer must bring, by type of trade. */
export const REQUIRED_DOCUMENTS: Record<TradeType, DocumentType[]> = {
  Purchase: ["Official ID", "Proof of address"],
  Sale: ["Official ID", "Proof of address", "Invoice or title", "Registration card", "No-debt proof"],
};
export const DOCUMENT_TYPES = [...new Set(Object.values(REQUIRED_DOCUMENTS).flat())];

export interface StaffMember {
  staffId: number;
  name: string;
  email: string;
}

// ---------------------------------------------------------------- prices

export interface PriceInput {
  tradeType: TradeType;
  basePrice: number | null;
  year: number;
  mileage: number;
  tireCondition: Condition | null;
  /** Damage found in the inspection (flow 5). 0 before the inspection. */
  damageAmount: number;
  paymentMethod: PaymentMethod | null;
  currentYear: number;
}

export interface PriceLine {
  concept: string;
  amount: number;
}

export interface PriceBreakdown {
  basePrice: number;
  /** Negative lines that lower the price (mileage, tires, damage). */
  adjustments: PriceLine[];
  charges: PriceLine[];
  discounts: PriceLine[];
  mileageAdjustment: number;
  /** Tires + damage: price_breakdowns has a single column for both. */
  damageAdjustment: number;
  totalCharges: number;
  totalDiscounts: number;
  finalPrice: number;
  isEstimate: boolean;
  currency: string;
}

// ---------------------------------------------------------------- trades

export interface NewTrade {
  appointmentId: number;
  employeeId: number;
  carId: number;
  tradeType: TradeType;
  paymentMethod: PaymentMethod | null;
  price: number | null;
  estimatedPrice: number | null;
  /** NULL takes the car's sale_price (D8: a purchase lists the car at its catalog price). */
  listingPrice: number | null;
  /** Purchases reserve the car for 72 hours from the moment the trade is created. */
  reserve72Hours: boolean;
}

/** A trade with everything the customer or the staff can see about it. */
export interface TradeDetails {
  tradeId: number;
  tradeType: TradeType;
  status: string;
  isActive: boolean;
  paymentMethod: PaymentMethod | null;
  price: number | null;
  estimatedPrice: number | null;
  listingPrice: number | null;
  tradeDate: string;
  reservedUntil: string | null;
  employeeId: number;
  employeeName: string;
  employeeEmail: string;
  paymentReference: string | null;
  priceOverride: boolean;
  managerComments: string | null;
  rejectionReason: string | null;
  cancelReason: string | null;
  registeredAt: string | null;
  decidedAt: string | null;
  managerId: number | null;
  car: {
    carId: number;
    vin: string;
    plates: string | null;
    brand: string;
    model: string;
    year: number;
    mileage: number;
    color: string;
    status: string;
    inventoryStatus: string;
    photos: string[];
  };
  appointment: {
    appointmentId: number;
    appointmentType: string;
    appointmentDatetime: string;
    status: string;
    clientName: string;
    clientPhone: string;
    clientEmail: string;
  };
  breakdown: {
    basePrice: number;
    mileageAdjustment: number;
    damageAdjustment: number;
    charges: number;
    discounts: number;
    finalPrice: number;
  } | null;
  documents: { documentType: DocumentType; status: string }[];
}

/** The trade row, locked with FOR UPDATE by the action that will change it (D11). */
export interface LockedTrade {
  tradeId: number;
  tradeType: TradeType;
  status: string;
  carId: number | null;
  appointmentId: number;
  price: number | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  tradeDate: string;
}

/** One line of the D2 checklist ("inspection", "document:Proof of address", ...). */
export interface RequirementCheck {
  requirement: string;
  met: boolean;
}

export interface NewInspection {
  mechanicalCondition: Condition;
  exteriorCondition: Condition;
  interiorCondition: Condition;
  faults: string | null;
  damage: string | null;
  observations: string | null;
  result: (typeof INSPECTION_RESULTS)[number];
}

export interface Inspection extends NewInspection {
  inspectionId: number;
  inspectionDate: string;
}

export interface RegisterInput {
  price: number;
  paymentMethod: PaymentMethod;
  paymentReference: string;
}

/** Everything the contract shows (US-18). */
export interface ContractData {
  tradeId: number;
  tradeType: TradeType;
  price: number | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  date: string | null;
  employeeName: string;
  client: { name: string | null; phone: string | null; email: string | null };
  car: { vin: string | null; plates: string | null; brand: string | null; model: string | null; year: number | null; mileage: number | null; color: string | null };
}
