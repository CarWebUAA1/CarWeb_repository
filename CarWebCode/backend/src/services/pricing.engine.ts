import { PRICING, type PricingConfig } from "../config/pricing.js";
import { HttpError } from "../errors/HttpError.js";

export type TradeType = "Purchase" | "Sale";
export type PaymentMethod = "Cash" | "Bank transfer" | "Financing";
export type TireCondition = "Good" | "Fair" | "Poor";

export const PAYMENT_METHODS: readonly PaymentMethod[] = ["Cash", "Bank transfer", "Financing"];

export interface PriceInput {
  tradeType: TradeType;
  basePrice: number | null;
  year: number;
  mileage: number;
  tireCondition: TireCondition | null;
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
  /** Positive amounts added to the price. */
  charges: PriceLine[];
  /** Positive amounts subtracted from the price. */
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

/** The price cannot be calculated (no base price, or the result is not positive). */
export class PriceNotAvailableError extends HttpError {
  constructor(message = "We cannot calculate the price of this car right now; the dealership has been notified.") {
    super(422, message);
    this.name = "PriceNotAvailableError";
  }
}

// Everything is calculated in cents (integers) so decimals never drift.
const toCents = (pesos: number) => Math.round(pesos * 100);
const toPesos = (cents: number) => cents / 100;
const percentOf = (cents: number, percent: number) => Math.round((cents * percent) / 100);
// Math.round(-0) is -0; prices never show "-0".
const clean = (cents: number) => (cents === 0 ? 0 : cents);

/**
 * Calculates a price breakdown. Pure: it reads nothing from the database or the clock,
 * everything comes in `input` (and the rules in `config`), so it is easy to test.
 *
 * finalPrice = basePrice + mileageAdjustment + damageAdjustment + totalCharges - totalDiscounts
 */
export function calculatePrice(input: PriceInput, config: PricingConfig = PRICING): PriceBreakdown {
  if (input.basePrice === null || !Number.isFinite(input.basePrice) || input.basePrice <= 0) {
    throw new PriceNotAvailableError();
  }

  const base = toCents(input.basePrice);
  const adjustments: { concept: string; cents: number }[] = [];
  const charges: { concept: string; cents: number }[] = [];
  const discounts: { concept: string; cents: number }[] = [];

  // Mileage: only above the expected mileage, per complete 1,000 km, with a cap.
  const ageYears = Math.max(1, input.currentYear - input.year);
  const extraKm = Math.max(0, input.mileage - config.expectedKmPerYear * ageYears);
  const mileagePercent = Math.min(
    config.mileage.maxPercent,
    Math.floor(extraKm / 1000) * config.mileage.percentPer1000Km,
  );
  const mileageCents = clean(-percentOf(base, mileagePercent));
  if (mileageCents !== 0) {
    adjustments.push({ concept: `Mileage above expected (${extraKm.toLocaleString("en-US")} km)`, cents: mileageCents });
  }

  // Tires and damage share price_breakdowns.damage_adjustment.
  const tireCents = input.tireCondition ? clean(-percentOf(base, config.tires[input.tireCondition])) : 0;
  if (tireCents !== 0) {
    adjustments.push({ concept: `Tire condition (${input.tireCondition})`, cents: tireCents });
  }
  const damageCents = clean(-toCents(Math.max(0, input.damageAmount)));
  if (damageCents !== 0) {
    adjustments.push({ concept: "Damage found in the inspection", cents: damageCents });
  }

  if (input.tradeType === "Purchase") {
    charges.push({ concept: "Administrative fee", cents: toCents(config.purchase.administrativeFee) });
    if (input.paymentMethod === "Financing") {
      charges.push({ concept: "Financing fee", cents: percentOf(base, config.purchase.financingFeePercent) });
    }
    if (input.paymentMethod === "Cash") {
      discounts.push({ concept: "Cash payment discount", cents: percentOf(base, config.purchase.cashDiscountPercent) });
    }
  } else {
    discounts.push({ concept: "Dealership purchase margin", cents: percentOf(base, config.sale.dealerMarginPercent) });
  }

  const damageAdjustment = tireCents + damageCents;
  const totalCharges = charges.reduce((sum, line) => sum + line.cents, 0);
  const totalDiscounts = discounts.reduce((sum, line) => sum + line.cents, 0);
  const finalCents = base + mileageCents + damageAdjustment + totalCharges - totalDiscounts;

  if (finalCents <= 0) {
    throw new PriceNotAvailableError();
  }

  const lines = (list: { concept: string; cents: number }[]): PriceLine[] =>
    list.map((line) => ({ concept: line.concept, amount: toPesos(line.cents) }));

  return {
    basePrice: toPesos(base),
    adjustments: lines(adjustments),
    charges: lines(charges),
    discounts: lines(discounts),
    mileageAdjustment: toPesos(mileageCents),
    damageAdjustment: toPesos(clean(damageAdjustment)),
    totalCharges: toPesos(totalCharges),
    totalDiscounts: toPesos(totalDiscounts),
    finalPrice: toPesos(finalCents),
    isEstimate: input.tradeType === "Sale",
    currency: config.currency,
  };
}
