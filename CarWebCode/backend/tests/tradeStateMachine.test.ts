import { describe, expect, it } from "vitest";
import { assertTransition } from "../src/services/tradeStateMachine.ts";

describe("trade state machine (D1)", () => {
  it("allows the flow 6 changes", () => {
    expect(() => assertTransition("trade", "In progress", "Pending approval")).not.toThrow();
    expect(() => assertTransition("trade", "Pending approval", "Completed")).not.toThrow();
    expect(() => assertTransition("car", "Reserved", "Sold")).not.toThrow();
  });

  it("refuses any other change with a 409", () => {
    expect(() => assertTransition("trade", "Completed", "In progress")).toThrow(expect.objectContaining({ status: 409 }));
    expect(() => assertTransition("car", "Sold", "Available")).toThrow(expect.objectContaining({ status: 409 }));
  });
});
