import { describe, expect, it } from "vitest";
import type { PriceInput } from "../src/models/trade.model.ts";
import { calculatePrice } from "../src/services/pricing.engine.ts";

const purchase: PriceInput = {
  tradeType: "Purchase",
  basePrice: 300_000,
  year: 2024,
  mileage: 10_000,
  tireCondition: null,
  damageAmount: 0,
  paymentMethod: "Bank transfer",
  currentYear: 2026,
};

describe("calculatePrice (US-11)", () => {
  it("adds the administrative fee to a purchase", () => {
    const b = calculatePrice(purchase);
    expect(b.finalPrice).toBe(303_500);
    expect(b.isEstimate).toBe(false);
  });

  it("gives a cash discount and charges a financing fee", () => {
    expect(calculatePrice({ ...purchase, paymentMethod: "Cash" }).finalPrice).toBe(300_500);
    expect(calculatePrice({ ...purchase, paymentMethod: "Financing" }).finalPrice).toBe(309_500);
  });

  it("lowers the price for extra mileage and worn tires", () => {
    // 2 years -> 30,000 km expected; 20,000 km extra -> 10 %; poor tires -> 5 %
    const b = calculatePrice({ ...purchase, mileage: 50_000, tireCondition: "Poor" });
    expect(b.mileageAdjustment).toBe(-30_000);
    expect(b.damageAdjustment).toBe(-15_000);
  });

  it("takes the dealership margin from a sale and marks it as an estimate", () => {
    const b = calculatePrice({ ...purchase, tradeType: "Sale", paymentMethod: null });
    expect(b.finalPrice).toBe(255_000);
    expect(b.isEstimate).toBe(true);
  });

  it("answers 422 without a base price", () => {
    expect(() => calculatePrice({ ...purchase, basePrice: null })).toThrow(expect.objectContaining({ status: 422 }));
  });
});
