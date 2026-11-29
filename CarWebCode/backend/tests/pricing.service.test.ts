import type { Pool } from "mysql2/promise";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "../src/errors/HttpError.js";
import type { PricingRepository } from "../src/repositories/pricing.repository.js";
import { ALERT_COOLDOWN_MS, ManagerAlertService } from "../src/services/managerAlert.service.js";
import { flushMailQueue, LogMailer, maskEmail, sendWithRetry, setMailer, type MailMessage } from "../src/services/mailer.js";
import { PriceNotAvailableError } from "../src/services/pricing.engine.js";
import { PricingService } from "../src/services/pricing.service.js";
import { localDateTime, logEvent } from "../src/utils/logger.js";

const conn = { beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn(), execute: vi.fn() };
const pool = { getConnection: vi.fn(async () => conn) } as unknown as Pool;

function repository(changes: Partial<Record<keyof PricingRepository, unknown>> = {}) {
  return {
    findCarForQuote: vi.fn(async () => ({
      carId: 1, status: "Available", brand: "Toyota", model: "Corolla", year: 2021, mileage: 75_000,
      tireCondition: "Good", basePrice: 200_000, salePrice: 210_000,
    })),
    referenceBasePrice: vi.fn(async () => 200_000),
    managers: vi.fn(async () => [{ staffId: 1, name: "Maria Lopez", email: "maria.lopez@carweb.test" }]),
    notifyStaff: vi.fn(async () => undefined),
    findTradeForRecalc: vi.fn(async () => ({
      tradeId: 9, tradeType: "Purchase", paymentMethod: "Bank transfer", year: 2021, mileage: 75_000, basePrice: 200_000,
    })),
    saveBreakdown: vi.fn(async () => undefined),
    updateTradePrice: vi.fn(async () => undefined),
    ...changes,
  } as unknown as PricingRepository & Record<string, ReturnType<typeof vi.fn>>;
}

const sent: MailMessage[] = [];

beforeEach(() => {
  Object.values(conn).forEach((fn) => fn.mockReset());
  sent.length = 0;
  setMailer({ send: async (m) => void sent.push(m) });
});

afterEach(() => setMailer(new LogMailer()));

describe("PricingService", () => {
  it("quotes an available car without saving anything", async () => {
    const repo = repository();
    const service = new PricingService(repo, { notifyMissingPrice: vi.fn() }, pool, () => 2026);

    const b = await service.quoteCar(1, "Cash");

    expect(b.finalPrice).toBe(201_500);
    expect(repo.saveBreakdown).not.toHaveBeenCalled();
  });

  it("answers 404 for a car that does not exist or is not available", async () => {
    const service = new PricingService(
      repository({ findCarForQuote: vi.fn(async () => ({ carId: 4, status: "Reserved" })) }),
      { notifyMissingPrice: vi.fn() }, pool,
    );
    await expect(service.quoteCar(4, "Cash")).rejects.toBeInstanceOf(NotFoundError);

    const missing = new PricingService(repository({ findCarForQuote: vi.fn(async () => null) }), { notifyMissingPrice: vi.fn() }, pool);
    await expect(missing.quoteCar(99, "Cash")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("alerts the managers when the car has no base price", async () => {
    const notifyMissingPrice = vi.fn(async () => true);
    const service = new PricingService(
      repository({
        findCarForQuote: vi.fn(async () => ({
          carId: 7, status: "Available", brand: "VW", model: "Jetta", year: 2017, mileage: 1, tireCondition: null, basePrice: null, salePrice: null,
        })),
      }),
      { notifyMissingPrice }, pool,
    );

    await expect(service.quoteCar(7, "Cash")).rejects.toBeInstanceOf(PriceNotAvailableError);
    expect(notifyMissingPrice).toHaveBeenCalledWith({ carId: 7, brand: "VW", model: "Jetta", year: 2017 });
  });

  it("estimates an offered car from the reference price, and alerts when there is none", async () => {
    const notifyMissingPrice = vi.fn(async () => true);
    const service = new PricingService(repository(), { notifyMissingPrice }, pool, () => 2026);
    const estimate = await service.estimateOffer({ brand: "Toyota", model: "Corolla", year: 2021, mileage: 75_000 });
    expect(estimate).toMatchObject({ isEstimate: true, finalPrice: 170_000 });

    const none = new PricingService(repository({ referenceBasePrice: vi.fn(async () => null) }), { notifyMissingPrice }, pool);
    await expect(none.estimateOffer({ brand: "Lada", model: "Niva", year: 2020, mileage: 1 })).rejects.toBeInstanceOf(PriceNotAvailableError);
    expect(notifyMissingPrice).toHaveBeenCalledWith({ brand: "Lada", model: "Niva", year: 2020 });
  });

  it("saves a breakdown through the repository inside the given transaction", async () => {
    const repo = repository();
    const service = new PricingService(repo, { notifyMissingPrice: vi.fn() }, pool, () => 2026);
    const b = service.calculate({
      tradeType: "Purchase", basePrice: 100_000, year: 2025, mileage: 0, tireCondition: null,
      damageAmount: 0, paymentMethod: "Cash", currentYear: 2026,
    });

    await service.saveBreakdown(5, b, conn as never);

    expect(repo.saveBreakdown).toHaveBeenCalledWith(conn, 5, b);
  });

  it("U4.8 recalculateForTrade lowers the final price by exactly the damage and replaces the breakdown", async () => {
    const repo = repository();
    const service = new PricingService(repo, { notifyMissingPrice: vi.fn() }, pool, () => 2026);
    const before = await service.quoteCar(1, "Bank transfer");

    const after = await service.recalculateForTrade(9, 12_345.67, "Good");

    expect(after.finalPrice).toBe(Math.round((before.finalPrice - 12_345.67) * 100) / 100);
    expect(repo.saveBreakdown).toHaveBeenCalledWith(conn, 9, after);
    expect(repo.updateTradePrice).toHaveBeenCalledWith(conn, 9, after.finalPrice);
    expect(conn.commit).toHaveBeenCalled();
  });

  it("recalculateForTrade rolls back and answers 404 for an unknown trade", async () => {
    const service = new PricingService(repository({ findTradeForRecalc: vi.fn(async () => null) }), { notifyMissingPrice: vi.fn() }, pool);

    await expect(service.recalculateForTrade(404, 0, null)).rejects.toBeInstanceOf(NotFoundError);
    expect(conn.rollback).toHaveBeenCalled();
    expect(conn.commit).not.toHaveBeenCalled();
  });
});

describe("ManagerAlertService", () => {
  it("emails and notifies every manager, at most once per car every 24 hours", async () => {
    let now = 1_000;
    const repo = repository({
      managers: vi.fn(async () => [
        { staffId: 1, name: "Maria", email: "maria@carweb.test" },
        { staffId: 4, name: "Jorge", email: "jorge@carweb.test" },
      ]),
    });
    const alerts = new ManagerAlertService(repo, () => now);
    const car = { carId: 7, brand: "VW", model: "Jetta", year: 2017 };

    expect(await alerts.notifyMissingPrice(car)).toBe(true);
    expect(await alerts.notifyMissingPrice(car)).toBe(false);
    now += ALERT_COOLDOWN_MS;
    expect(await alerts.notifyMissingPrice(car)).toBe(true);
    await flushMailQueue();

    expect(sent.map((m) => m.to)).toEqual(["maria@carweb.test", "jorge@carweb.test", "maria@carweb.test", "jorge@carweb.test"]);
    expect(sent[0]?.subject).toContain("VW Jetta 2017 (car 7)");
    expect(repo.notifyStaff).toHaveBeenCalledWith([1, 4], expect.stringContaining("no base price"));
  });

  it("groups offered cars by brand, model and year, ignoring case", async () => {
    const alerts = new ManagerAlertService(repository());
    expect(await alerts.notifyMissingPrice({ brand: "Lada", model: "Niva", year: 2020 })).toBe(true);
    expect(await alerts.notifyMissingPrice({ brand: " lada", model: "NIVA ", year: 2020 })).toBe(false);
    expect(await alerts.notifyMissingPrice({ brand: "Lada", model: "Niva", year: 2021 })).toBe(true);
  });

  it("never fails the customer's request when the alert cannot be sent", async () => {
    const alerts = new ManagerAlertService(repository({ managers: vi.fn(async () => { throw new Error("db down"); }) }));
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

    expect(await alerts.notifyMissingPrice({ carId: 1, brand: "a", model: "b", year: 2020 })).toBe(false);
    expect(log.mock.calls.some(([line]) => String(line).includes("price.alert_failed"))).toBe(true);
    log.mockRestore();
  });
});

describe("mailer and logger", () => {
  it("retries a failing email and gives up after the last attempt", async () => {
    let calls = 0;
    const flaky = { send: async () => { calls++; if (calls < 3) throw new Error("smtp down"); } };
    await sendWithRetry(flaky, { to: "a@b.c", subject: "s", text: "t" }, 3, 0);
    expect(calls).toBe(3);

    const broken = { send: vi.fn(async () => { throw new Error("smtp down"); }) };
    await expect(sendWithRetry(broken, { to: "a@b.c", subject: "s", text: "t" }, 2, 0)).rejects.toThrow("smtp down");
    expect(broken.send).toHaveBeenCalledTimes(2);
  });

  it("masks the address in the logs", async () => {
    expect(maskEmail("sofia.mendez@example.com")).toBe("s***@example.com");
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await new LogMailer().send({ to: "sofia.mendez@example.com", subject: "Hi", text: "secret" });
    expect(log.mock.calls[0]?.[0]).toContain("s***@example.com");
    expect(log.mock.calls[0]?.[0]).not.toContain("secret");
    log.mockRestore();
  });

  it("writes one JSON line with the Mexico City date", () => {
    const out = { log: vi.fn() };
    logEvent("trade.purchase_requested", { tradeId: 3, price: 100 }, out);
    const line = JSON.parse(out.log.mock.calls[0]?.[0] as string);
    expect(line).toMatchObject({ event: "trade.purchase_requested", tradeId: 3, price: 100 });
    expect(line.date).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    // 18:00 UTC is 12:00 in Mexico City (UTC-6, no daylight saving time since 2022).
    expect(localDateTime(new Date("2026-11-28T18:00:00Z"))).toBe("2026-11-28 12:00:00");
  });
});
