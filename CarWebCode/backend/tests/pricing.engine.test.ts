import { describe, expect, it } from "vitest";
import { calculatePrice, PriceNotAvailableError, type PriceInput } from "../src/services/pricing.engine.js";

// A 2021 car in 2026 (5 years) is expected to have 75,000 km.
const purchase = (changes: Partial<PriceInput> = {}): PriceInput => ({
  tradeType: "Purchase",
  basePrice: 200_000,
  year: 2021,
  mileage: 75_000,
  tireCondition: "Good",
  damageAmount: 0,
  paymentMethod: "Bank transfer",
  currentYear: 2026,
  ...changes,
});

/** The breakdown always adds up: base + adjustments + charges - discounts = final. */
function expectItAddsUp(b: ReturnType<typeof calculatePrice>) {
  const cents = (n: number) => Math.round(n * 100);
  expect(cents(b.basePrice) + cents(b.mileageAdjustment) + cents(b.damageAdjustment) + cents(b.totalCharges) - cents(b.totalDiscounts))
    .toBe(cents(b.finalPrice));
  expect(cents(b.mileageAdjustment) + cents(b.damageAdjustment)).toBe(b.adjustments.reduce((s, l) => s + cents(l.amount), 0));
  expect(cents(b.totalCharges)).toBe(b.charges.reduce((s, l) => s + cents(l.amount), 0));
  expect(cents(b.totalDiscounts)).toBe(b.discounts.reduce((s, l) => s + cents(l.amount), 0));
}

describe("calculatePrice (US-11)", () => {
  it("U4.1 expected mileage, good tires, cash purchase: no adjustments, fee and cash discount", () => {
    const b = calculatePrice(purchase({ paymentMethod: "Cash" }));

    expect(b.mileageAdjustment).toBe(0);
    expect(b.damageAdjustment).toBe(0);
    expect(b.adjustments).toEqual([]);
    expect(b.charges).toEqual([{ concept: "Administrative fee", amount: 3500 }]);
    expect(b.discounts).toEqual([{ concept: "Cash payment discount", amount: 2000 }]);
    expect(b.finalPrice).toBe(200_000 + 3_500 - 2_000);
    expect(b.isEstimate).toBe(false);
    expect(b.currency).toBe("MXN");
    expectItAddsUp(b);
  });

  it("U4.2 very high mileage: the adjustment stops at -20 %", () => {
    const b = calculatePrice(purchase({ mileage: 900_000 }));

    expect(b.mileageAdjustment).toBe(-40_000);
    expectItAddsUp(b);
  });

  it("charges 0.5 % per complete 1,000 km above the expected mileage, and nothing for low mileage", () => {
    expect(calculatePrice(purchase({ mileage: 85_999 })).mileageAdjustment).toBe(-10_000); // 10 complete thousands -> 5 %
    expect(calculatePrice(purchase({ mileage: 1_000 })).mileageAdjustment).toBe(0);
    // A car of the current year counts as 1 year old (15,000 km expected).
    expect(calculatePrice(purchase({ year: 2026, mileage: 17_000 })).mileageAdjustment).toBe(-2_000);
  });

  it("U4.3 Fair and Poor tires lower the price 2 % and 5 % inside damageAdjustment", () => {
    const fair = calculatePrice(purchase({ tireCondition: "Fair" }));
    const poor = calculatePrice(purchase({ tireCondition: "Poor" }));

    expect(fair.damageAdjustment).toBe(-4_000);
    expect(fair.adjustments).toEqual([{ concept: "Tire condition (Fair)", amount: -4_000 }]);
    expect(poor.damageAdjustment).toBe(-10_000);
    expectItAddsUp(fair);
    expectItAddsUp(poor);
  });

  it("ignores the tires when their condition is unknown", () => {
    expect(calculatePrice(purchase({ tireCondition: null })).damageAdjustment).toBe(0);
  });

  it("U4.4 financing adds a 2 % fee as a charge", () => {
    const b = calculatePrice(purchase({ paymentMethod: "Financing" }));

    expect(b.charges).toEqual([
      { concept: "Administrative fee", amount: 3_500 },
      { concept: "Financing fee", amount: 4_000 },
    ]);
    expect(b.discounts).toEqual([]);
    expect(b.finalPrice).toBe(207_500);
    expectItAddsUp(b);
  });

  it("U4.5 a sale is an estimate with the 15 % dealership margin and no administrative fee", () => {
    const b = calculatePrice(purchase({ tradeType: "Sale", paymentMethod: null, tireCondition: null }));

    expect(b.isEstimate).toBe(true);
    expect(b.charges).toEqual([]);
    expect(b.discounts).toEqual([{ concept: "Dealership purchase margin", amount: 30_000 }]);
    expect(b.finalPrice).toBe(170_000);
    expectItAddsUp(b);
  });

  it("U4.6 throws PriceNotAvailableError without a base price or when the final price is not positive", () => {
    expect(() => calculatePrice(purchase({ basePrice: null }))).toThrow(PriceNotAvailableError);
    expect(() => calculatePrice(purchase({ basePrice: 0 }))).toThrow(PriceNotAvailableError);
    expect(() => calculatePrice(purchase({ damageAmount: 1_000_000 }))).toThrow(PriceNotAvailableError);

    const error = (() => {
      try {
        calculatePrice(purchase({ basePrice: null }));
      } catch (e) {
        return e as PriceNotAvailableError;
      }
    })();
    expect(error?.status).toBe(422);
  });

  it("U4.7 amounts with cents add up exactly to 2 decimals", () => {
    const b = calculatePrice(
      purchase({ basePrice: 199_999.99, mileage: 101_234, tireCondition: "Fair", damageAmount: 1_234.56, paymentMethod: "Financing" }),
    );

    expectItAddsUp(b);
    for (const amount of [b.basePrice, b.mileageAdjustment, b.damageAdjustment, b.totalCharges, b.totalDiscounts, b.finalPrice]) {
      expect(Math.round(amount * 100) / 100).toBe(amount);
    }
    // 199,999.99 - 26,000.00 (13 %) - 4,000.00 (tires) - 1,234.56 (damage) + 3,500.00 + 4,000.00 (2 %)
    expect(b.finalPrice).toBe(176_265.43);
  });

  it("never returns -0", () => {
    const b = calculatePrice(purchase());
    expect(Object.is(b.mileageAdjustment, -0)).toBe(false);
    expect(Object.is(b.damageAdjustment, -0)).toBe(false);
  });

  it("U4.9 1,000 calculations take less than 2 seconds", () => {
    const start = performance.now();
    for (let i = 0; i < 1_000; i++) {
      calculatePrice(purchase({ mileage: 50_000 + i * 100, paymentMethod: i % 2 ? "Cash" : "Financing" }));
    }
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});
