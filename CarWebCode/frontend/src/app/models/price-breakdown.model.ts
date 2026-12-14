// Mirrors backend/src/services/pricing.engine.ts (US-11 See the price breakdown).

export const PAYMENT_METHODS = ['Cash', 'Bank transfer', 'Financing'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface PriceLine {
  concept: string;
  amount: number;
}

/**
 * How a price was calculated. Always comes from the API: the browser never calculates
 * or sends a price.
 * finalPrice = basePrice + adjustments (negative) + charges - discounts
 */
export interface PriceBreakdown {
  basePrice: number;
  /** Negative amounts (mileage, tires, damage). */
  adjustments: PriceLine[];
  /** Positive amounts added to the price. */
  charges: PriceLine[];
  /** Positive amounts subtracted from the price. */
  discounts: PriceLine[];
  mileageAdjustment: number;
  damageAdjustment: number;
  totalCharges: number;
  totalDiscounts: number;
  finalPrice: number;
  /** True for a car the customer sells: the price is confirmed at the inspection. */
  isEstimate: boolean;
  currency: string;
}

export const ESTIMATE_LABEL = 'Estimated – subject to inspection';
