import { describe, expect, it } from "vitest";
import { assertTransition, canTransition, InvalidTransitionError } from "../src/domain/tradeStateMachine.js";
import { formatNumber, localYear } from "../src/services/counter.service.js";

describe("tradeStateMachine (D1)", () => {
  it.each([
    ["trade", "In progress", "Pending approval"],
    ["trade", "Pending approval", "In progress"],
    ["trade", "Pending approval", "Completed"],
    ["trade", "Pending approval", "Rejected"],
    ["trade", "In progress", "Cancelled"],
    ["trade", "In progress", "Rejected"],
    ["car", "Reserved", "Sold"],
    ["car", "Reserved", "Available"],
    ["car", "Pending evaluation", "Available"],
    ["car", "Pending evaluation", "Spare parts"],
  ] as const)("U6.1 allows %s %s -> %s", (kind, from, to) => {
    expect(canTransition(kind, from, to)).toBe(true);
    expect(() => assertTransition(kind, from, to)).not.toThrow();
  });

  it.each([
    ["trade", "Completed", "In progress"],
    ["trade", "Rejected", "Completed"],
    ["trade", "Cancelled", "In progress"],
    ["trade", "In progress", "Completed"],
    ["car", "Sold", "Available"],
    ["car", "Available", "Sold"],
    ["car", "Unknown", "Sold"],
  ] as const)("U6.2 rejects %s %s -> %s with a 409", (kind, from, to) => {
    expect(canTransition(kind, from, to)).toBe(false);
    expect(() => assertTransition(kind, from, to)).toThrow(InvalidTransitionError);
    try {
      assertTransition(kind, from, to);
    } catch (error) {
      expect((error as InvalidTransitionError).status).toBe(409);
    }
  });
});

describe("counter numbers (D4)", () => {
  it("U6.3 formats contract and receipt numbers with 4 digits", () => {
    expect(formatNumber("contract", 2026, 7)).toBe("CT-2026-0007");
    expect(formatNumber("receipt", 2027, 123)).toBe("RC-2027-0123");
    expect(formatNumber("contract", 2026, 12345)).toBe("CT-2026-12345");
  });

  it("uses the year of Mexico City, not the server's", () => {
    // 2027-01-01 03:00 UTC is still 2026-12-31 in Mexico City (UTC-6).
    expect(localYear(new Date("2027-01-01T03:00:00Z"))).toBe(2026);
    expect(localYear(new Date("2027-01-01T07:00:00Z"))).toBe(2027);
  });
});
