import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ContractData } from "../src/repositories/tradeClosing.repository.js";
import { assertContractData, formatMoney, missingContractFields, renderContractPdf } from "../src/services/contract.service.js";

function contractData(changes: Partial<ContractData> = {}): ContractData {
  return {
    tradeId: 10,
    tradeType: "Purchase",
    price: 255000,
    paymentMethod: "Cash",
    paymentReference: "REF-0001",
    date: "2026-11-29 10:00:00",
    employeeName: "Ana Torres",
    client: { name: "Elena Ruiz", phone: "4493004004", email: "elena.ruiz@example.com" },
    car: { vin: "3TMCZ5AN1LM000001", plates: "AGS-101-A", brand: "Toyota", model: "Corolla", year: 2020, mileage: 45200, color: "White" },
    ...changes,
  };
}

describe("contract data (US-18)", () => {
  it("U6.4 lists every missing field (no VIN, no customer name)", () => {
    const data = contractData({
      client: { name: " ", phone: null, email: null },
      car: { ...contractData().car, vin: null },
    });
    expect(missingContractFields(data)).toEqual(["clientName", "vin"]);
    expect(() => assertContractData(data)).toThrow(expect.objectContaining({ status: 422, details: { missing: ["clientName", "vin"] } }));
  });

  it("accepts complete data, with optional plates and phone", () => {
    const data = contractData({ car: { ...contractData().car, plates: null }, client: { name: "Elena Ruiz", phone: null, email: null } });
    expect(missingContractFields(data)).toEqual([]);
    expect(() => assertContractData(data)).not.toThrow();
  });

  it("formats amounts as Mexican pesos", () => {
    expect(formatMoney(255000)).toBe("$255,000.00 MXN");
    expect(formatMoney(1234.5)).toBe("$1,234.50 MXN");
  });
});

describe("contract PDF (US-18)", () => {
  let folder: string;
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "carweb-contract-"));
  });
  afterAll(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("U6.5 writes a real PDF with the contract number and the VIN in less than 5 s", async () => {
    const file = join(folder, "CT-2026-0007.pdf");
    const started = Date.now();
    await renderContractPdf(contractData(), "CT-2026-0007", file);
    expect(Date.now() - started).toBeLessThan(5000);

    const bytes = await readFile(file);
    expect(bytes.subarray(0, 4).toString("latin1")).toBe("%PDF");
    const text = bytes.toString("latin1");
    expect(text).toContain("CT-2026-0007");
    expect(text).toContain("3TMCZ5AN1LM000001");
  });

  it("renders a sale (the dealership buys) without plates", async () => {
    const file = join(folder, "CT-2026-0008.pdf");
    await renderContractPdf(contractData({ tradeType: "Sale", paymentMethod: "Bank transfer", car: { ...contractData().car, plates: null } }), "CT-2026-0008", file);
    expect((await readFile(file)).subarray(0, 4).toString("latin1")).toBe("%PDF");
  });
});
