/**
 * Price rules of the dealership (US-11 See the price breakdown).
 *
 * These numbers are EXAMPLE values agreed for development: the team adjusts them
 * with the client here, without touching the pricing code (services/pricing.engine.ts).
 * Percentages are written as percentages (2 = 2 %).
 */
export const PRICING = {
  currency: "MXN",

  /** Mileage a car is expected to have per year of age (minimum 1 year). */
  expectedKmPerYear: 15_000,

  /** Price lost per each complete 1,000 km above the expected mileage, with a cap. Low mileage never adds. */
  mileage: {
    percentPer1000Km: 0.5,
    maxPercent: 20,
  },

  /** Price lost for the tire condition (only when the condition is known). */
  tires: {
    Good: 0,
    Fair: 2,
    Poor: 5,
  },

  /** Only when the customer buys a car from the dealership. */
  purchase: {
    administrativeFee: 3_500,
    financingFeePercent: 2,
    cashDiscountPercent: 1,
  },

  /** Only when the customer sells a car to the dealership. */
  sale: {
    dealerMarginPercent: 15,
  },
} as const;

export type PricingConfig = typeof PRICING;
