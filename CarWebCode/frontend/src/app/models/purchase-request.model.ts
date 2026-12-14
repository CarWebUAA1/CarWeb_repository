// Mirrors backend/src/services/purchaseRequest.service.ts (US-09 Request to buy a car).
import { PaymentMethod, PriceBreakdown } from './price-breakdown.model';

export interface PurchaseRequest {
  carId: number;
  paymentMethod: PaymentMethod;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  /** "YYYY-MM-DD HH:MM:SS", one of the free slots. */
  appointmentDatetime: string;
}

export interface SlotsResponse {
  carId: number;
  /** "YYYY-MM-DD HH:MM:SS" within the next 72 hours. */
  slots: string[];
}

export interface PurchaseRequestResponse {
  tradeId: number;
  appointmentId: number;
  status: string;
  reservedUntil: string;
  appointmentDatetime: string;
  paymentMethod: PaymentMethod;
  car: { carId: number; brand: string; model: string; year: number };
  breakdown: PriceBreakdown;
  documents: string[];
  /** Token of the "see or cancel my request" link. */
  manageToken: string;
}
