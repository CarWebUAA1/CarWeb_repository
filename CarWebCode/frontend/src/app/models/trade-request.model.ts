// Mirrors backend/src/services/trade.service.ts: a request seen from the customer's link.
import { PaymentMethod, PriceBreakdown } from './price-breakdown.model';

export interface RequiredDocument {
  documentType: string;
  status: 'Pending' | 'Received' | 'Rejected';
}

export interface CustomerRequest {
  tradeId: number;
  tradeType: 'Purchase' | 'Sale';
  status: string;
  paymentMethod: PaymentMethod | null;
  reservedUntil: string | null;
  price: number | null;
  estimatedPrice: number | null;
  listingPrice: number | null;
  car: { brand: string; model: string; year: number; photos: string[] };
  appointment: { appointmentId: number; appointmentType: string; appointmentDatetime: string; status: string };
  breakdown: PriceBreakdown | null;
  documents: RequiredDocument[];
  canCancel: boolean;
}

export interface CancelRequestResponse {
  tradeId: number;
  status: 'Cancelled';
  carReleased: boolean;
}
