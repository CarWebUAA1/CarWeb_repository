// Mirrors backend/src/services/tradeClosing.service.ts (flow 6: US-17, US-18, US-19).
import { PaymentMethod, PriceBreakdown } from './price-breakdown.model';

export const TRADE_STATUSES = ['In progress', 'Pending approval', 'Completed', 'Rejected', 'Cancelled'] as const;
export type TradeStatus = (typeof TRADE_STATUSES)[number];

export const CONDITIONS = ['Good', 'Fair', 'Poor'] as const;
export const INSPECTION_RESULTS = ['Fit for sale', 'Needs repair', 'Spare parts only'] as const;
export type InspectionResult = (typeof INSPECTION_RESULTS)[number];
export type DocumentStatus = 'Pending' | 'Received' | 'Rejected';

export interface TradeListItem {
  tradeId: number;
  tradeType: 'Purchase' | 'Sale';
  status: TradeStatus;
  tradeDate: string;
  registeredAt: string | null;
  price: number | null;
  calculatedPrice: number | null;
  priceOverride: boolean;
  hasManagerComments: boolean;
  clientName: string;
  employeeId: number;
  employeeName: string;
  car: { carId: number | null; brand: string | null; model: string | null; year: number | null };
}

/** One line of the checklist: "inspection", "document:Proof of address", "price_breakdown", "vin". */
export interface RequirementCheck {
  requirement: string;
  met: boolean;
}

export interface Inspection {
  inspectionId: number;
  inspectionDate: string;
  mechanicalCondition: string;
  exteriorCondition: string;
  interiorCondition: string;
  faults: string | null;
  damage: string | null;
  observations: string | null;
  result: InspectionResult;
}

export interface NewInspection {
  mechanicalCondition: string;
  exteriorCondition: string;
  interiorCondition: string;
  faults?: string;
  damage?: string;
  observations?: string;
  result: InspectionResult;
}

/** Everything the staff sees of a trade (GET /trades/:id). */
export interface TradeReview {
  tradeId: number;
  tradeType: 'Purchase' | 'Sale';
  status: TradeStatus;
  isActive: boolean;
  paymentMethod: PaymentMethod | null;
  paymentReference: string | null;
  price: number | null;
  calculatedPrice: number | null;
  priceOverride: boolean;
  managerComments: string | null;
  rejectionReason: string | null;
  cancelReason: string | null;
  tradeDate: string;
  registeredAt: string | null;
  decidedAt: string | null;
  employeeId: number;
  employeeName: string;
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
  priceBreakdown: PriceBreakdown | null;
  documents: { documentType: string; status: DocumentStatus }[];
  requirements: RequirementCheck[];
  missing: string[];
  latestInspection: Inspection | null;
  contract: { contractNumber: string; generatedAt: string; hasPdf: boolean; url: string } | null;
  receipt: { receiptNumber: string; issueDate: string; amount: number } | null;
}

export interface RegisterTradeRequest {
  price: number;
  paymentMethod: PaymentMethod;
  paymentReference: string;
}

/** "document:Proof of address" -> "Proof of address"; "inspection" -> "Inspection". */
export function requirementLabel(requirement: string): string {
  if (requirement.startsWith('document:')) return requirement.slice('document:'.length);
  const labels: Record<string, string> = {
    inspection: 'Inspection',
    price_breakdown: 'Price breakdown',
    vin: 'VIN of the car',
    price: 'Price',
    paymentMethod: 'Payment method',
    paymentReference: 'Payment reference',
    contract: 'Contract',
  };
  return labels[requirement] ?? requirement;
}
