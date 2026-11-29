/**
 * Flow 4 (US-09, US-10, US-11) against a real MySQL database: carweb_test, created from
 * sql/schema.sql and loaded again from sql/seed.sql before every test (see support/testDatabase.ts).
 * Skipped when MySQL cannot be reached with the credentials of backend/.env.
 */
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import request from "supertest";
import type { RowDataPacket } from "mysql2/promise";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canUseTestDatabase,
  createTestDatabase,
  resetTestData,
  TEST_DB_NAME,
  testConnection,
} from "./support/testDatabase.js";

// Must run before the app is imported: the connection pool reads DB_NAME when it is created.
const PHOTOS_DIR = await vi.hoisted(async () => {
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  process.env["DB_NAME"] = "carweb_test";
  // Offered cars' photos go to a temporary folder, not to uploads/cars.
  const dir = await mkdtemp(join(tmpdir(), "carweb-photos-"));
  process.env["PHOTOS_FOLDER"] = dir;
  return dir;
});

import { pool } from "../src/conf/dbConnection.js";
import { MySqlTradeRepository } from "../src/repositories/trade.repository.js";
import { AppRoutes } from "../src/routes/index.js";
import { Server } from "../src/server.js";
import { flushMailQueue, LogMailer, setMailer, type MailMessage } from "../src/services/mailer.js";
import { businessSlots, toSqlDatetime } from "../src/utils/schedule.js";

const dbReady = await canUseTestDatabase();
if (!dbReady) console.warn(`[flow4] MySQL is not reachable: skipping the integration tests on ${TEST_DB_NAME}`);

const HOUR = 60 * 60 * 1000;
const mails: MailMessage[] = [];
let app: Server["server"];

async function query<T extends RowDataPacket>(sql: string, params: unknown[] = []): Promise<T[]> {
  const conn = await testConnection();
  try {
    const [rows] = await conn.query<T[]>(sql, params);
    return rows;
  } finally {
    await conn.end();
  }
}

async function one(sql: string, params: unknown[] = []): Promise<RowDataPacket> {
  const rows = await query(sql, params);
  if (!rows[0]) throw new Error(`No rows for: ${sql}`);
  return rows[0];
}

async function freeSlots(carId: number): Promise<string[]> {
  const res = await request(app).get(`/api/v1/purchase-requests/slots?carId=${carId}`);
  expect(res.status).toBe(200);
  return res.body.slots;
}

/** A business-hours time more than 72 hours away (but within the 30 days appointments allow). */
function slotAfter72Hours(): string {
  const from = new Date(Date.now() + 73 * HOUR);
  const slot = businessSlots(from, new Date(from.getTime() + 7 * 24 * HOUR))[0];
  if (!slot) throw new Error("no business slot found");
  return toSqlDatetime(slot);
}

// Small but real images: the server checks the first bytes, not the name.
const JPG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
const PNG = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64");

// The customer's own car; there is a Toyota Corolla 2020 with base price 245,000 in the seed (car 1).
const offeredCar = {
  brand: "Toyota", model: "Corolla", year: 2020, version: "LE", mileage: 45_000,
  fuelType: "Gasoline", transmission: "Automatic", color: "Blue",
};

/** A "Sale evaluation" appointment made through the appointment flow, with its token. */
async function saleAppointment(email = "pablo.soto@example.com"): Promise<{ appointmentId: number; token: string }> {
  const [slot] = await freeSlots(2); // any time in business hours; car 2 is never reserved by these tests
  const res = await request(app).post("/api/v1/appointments").send({
    clientName: "Pablo Soto", clientPhone: "4493005005", clientEmail: email,
    appointmentType: "Sale evaluation", appointmentDatetime: slot,
  });
  expect(res.status).toBe(201);
  return { appointmentId: res.body.data.appointmentId, token: res.body.data.manageToken };
}

async function offerBody(changes: Record<string, unknown> = {}) {
  const { appointmentId, token } = await saleAppointment();
  return { ...offeredCar, vin: "1HGBH41JXMN109186", appointmentId, token, photos: [JPG, PNG, JPG], acceptEstimate: true, ...changes };
}

function purchaseBody(changes: Record<string, unknown> = {}) {
  return {
    carId: 1,
    paymentMethod: "Cash",
    clientName: "Elena Ruiz",
    clientPhone: "449 300 4004",
    clientEmail: "elena.ruiz@example.com",
    ...changes,
  };
}

describe.skipIf(!dbReady)("Flow 4 on MySQL (carweb_test)", () => {
  beforeAll(async () => {
    await createTestDatabase();
    app = new Server({ port: 0, routes: AppRoutes.router }).server;
  }, 60_000);

  beforeEach(async () => {
    await resetTestData();
    for (const file of await readdir(PHOTOS_DIR)) await rm(join(PHOTOS_DIR, file), { force: true });
    mails.length = 0;
    setMailer({ send: async (m) => void mails.push(m) });
  }, 30_000);

  afterEach(() => {
    vi.restoreAllMocks();
    setMailer(new LogMailer());
  });

  afterAll(async () => {
    await pool.end();
    await rm(PHOTOS_DIR, { recursive: true, force: true });
  });

  describe("US-11 price quote: GET /cars/:id/quote", () => {
    it("returns the breakdown of an available car without saving it", async () => {
      const res = await request(app).get("/api/v1/cars/1/quote?paymentMethod=Financing");

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ basePrice: 245_000, isEstimate: false, currency: "MXN" });
      expect(res.body.charges.map((c: { concept: string }) => c.concept)).toEqual(["Administrative fee", "Financing fee"]);
      expect((await one("SELECT COUNT(*) AS n FROM price_breakdowns"))["n"]).toBe(2);
    });

    it("answers 400 for an unknown payment method and 404 for a car that is not available", async () => {
      expect((await request(app).get("/api/v1/cars/1/quote?paymentMethod=Bitcoin")).status).toBe(400);
      expect((await request(app).get("/api/v1/cars/5/quote?paymentMethod=Cash")).status).toBe(404);
      expect((await request(app).get("/api/v1/cars/999/quote?paymentMethod=Cash")).status).toBe(404);
    });

    it("T4.14 a car without a base price answers 422 and emails the managers", async () => {
      await query("UPDATE cars SET base_price = NULL WHERE car_id = 2");

      const res = await request(app).get("/api/v1/cars/2/quote?paymentMethod=Cash");
      await flushMailQueue();

      expect(res.status).toBe(422);
      expect(res.body.error).toContain("the dealership has been notified");
      expect(mails.map((m) => m.to)).toEqual(["maria.lopez@carweb.test"]);
      expect(mails[0]?.subject).toContain("Honda Civic 2019 (car 2)");
    });
  });

  describe("US-09 purchase request: POST /purchase-requests", () => {
    it("lists free times only within the next 72 hours", async () => {
      const slots = await freeSlots(1);

      expect(slots.length).toBeGreaterThan(0);
      for (const slot of slots) {
        const time = new Date(slot.replace(" ", "T")).getTime();
        expect(time).toBeGreaterThan(Date.now());
        expect(time).toBeLessThanOrEqual(Date.now() + 72 * HOUR);
      }
      expect((await request(app).get("/api/v1/purchase-requests/slots?carId=4")).status).toBe(404);
    });

    it("T4.1 reserves the car and creates the appointment, the trade, its breakdown and documents", async () => {
      const [slot] = await freeSlots(1);
      const res = await request(app).post("/api/v1/purchase-requests").send(purchaseBody({ appointmentDatetime: slot }));
      await flushMailQueue();

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: "In progress", paymentMethod: "Cash", appointmentDatetime: slot });
      expect(res.body.documents).toEqual(["Official ID", "Proof of address"]);
      expect(res.body.manageToken).toMatch(/^[0-9a-f]{64}$/);

      const trade = await one(
        `SELECT t.*, TIMESTAMPDIFF(SECOND, t.trade_date, t.reserved_until) AS reserved_seconds
           FROM trades t WHERE trade_id = ?`,
        [res.body.tradeId],
      );
      expect(trade).toMatchObject({
        trade_type: "Purchase", status: "In progress", is_active: 1, payment_method: "Cash",
        employee_id: 2, car_id: 1, estimated_price: null,
      });
      expect(Number(trade["reserved_seconds"])).toBe(72 * 3600);
      expect(Number(trade["listing_price"])).toBe(255_000); // D8: the car's sale price
      expect(Number(trade["price"])).toBe(res.body.breakdown.finalPrice);

      expect((await one("SELECT status FROM cars WHERE car_id = 1"))["status"]).toBe("Reserved");
      const appointment = await one("SELECT * FROM appointments WHERE appointment_id = ?", [res.body.appointmentId]);
      expect(appointment).toMatchObject({ appointment_type: "Purchase", status: "Pending", car_id: 1, employee_id: 2 });

      const breakdowns = await query("SELECT * FROM price_breakdowns WHERE trade_id = ?", [res.body.tradeId]);
      expect(breakdowns).toHaveLength(1);
      expect(Number(breakdowns[0]?.["final_price"])).toBe(res.body.breakdown.finalPrice);
      const documents = await query("SELECT status FROM documents WHERE trade_id = ?", [res.body.tradeId]);
      expect(documents.map((d) => d["status"])).toEqual(["Pending", "Pending"]);

      expect(mails.map((m) => m.to)).toEqual(["elena.ruiz@example.com", "ana.torres@carweb.test"]);
      expect(mails[0]?.text).toContain(`/appointments/${res.body.appointmentId}/manage?token=${res.body.manageToken}`);
      expect(mails[0]?.text).toContain("Official ID, Proof of address");
    });

    it("T4.2 two customers asking for the same car at once: one gets it, the other a 409", async () => {
      const [first, second] = await freeSlots(1);
      const responses = await Promise.all([
        request(app).post("/api/v1/purchase-requests").send(purchaseBody({ appointmentDatetime: first })),
        request(app).post("/api/v1/purchase-requests").send(
          purchaseBody({ appointmentDatetime: second, clientEmail: "other.customer@example.com", clientName: "Other" }),
        ),
      ]);

      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(responses.find((r) => r.status === 409)?.body.error).toBe("This car was just reserved by someone else.");
      expect((await one("SELECT COUNT(*) AS n FROM trades WHERE car_id = 1 AND is_active = TRUE"))["n"]).toBe(1);
      expect((await one("SELECT COUNT(*) AS n FROM appointments WHERE appointment_type = 'Purchase' AND car_id = 1"))["n"]).toBe(1);
    });

    it("T4.3 a Reserved, Sold or Pending evaluation car answers 404 and saves nothing", async () => {
      const [slot] = await freeSlots(1);
      for (const carId of [4, 5, 7]) {
        const res = await request(app).post("/api/v1/purchase-requests").send(purchaseBody({ carId, appointmentDatetime: slot }));
        expect(res.status).toBe(404);
      }
      expect((await one("SELECT COUNT(*) AS n FROM trades"))["n"]).toBe(2);
      expect((await one("SELECT COUNT(*) AS n FROM appointments"))["n"]).toBe(5);
    });

    it("T4.4 sending a price answers 400", async () => {
      const [slot] = await freeSlots(1);
      for (const extra of [{ price: 1 }, { finalPrice: 1 }]) {
        const res = await request(app).post("/api/v1/purchase-requests").send(purchaseBody({ appointmentDatetime: slot, ...extra }));
        expect(res.status).toBe(400);
        expect(res.body.error).toContain("not allowed");
      }
      expect((await one("SELECT status FROM cars WHERE car_id = 1"))["status"]).toBe("Available");
    });

    it("T4.5 an appointment more than 72 hours away answers 422", async () => {
      const res = await request(app).post("/api/v1/purchase-requests").send(purchaseBody({ appointmentDatetime: slotAfter72Hours() }));

      expect(res.status).toBe(422);
      expect((await one("SELECT status FROM cars WHERE car_id = 1"))["status"]).toBe("Available");
    });

    it("T4.6 if saving the trade fails, everything is rolled back", async () => {
      vi.spyOn(MySqlTradeRepository.prototype, "insertTrade").mockRejectedValueOnce(new Error("disk full"));
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const [slot] = await freeSlots(1);

      const res = await request(app).post("/api/v1/purchase-requests").send(purchaseBody({ appointmentDatetime: slot }));
      await flushMailQueue();

      expect(res.status).toBe(500);
      expect((await one("SELECT status FROM cars WHERE car_id = 1"))["status"]).toBe("Available");
      expect((await one("SELECT COUNT(*) AS n FROM appointments"))["n"]).toBe(5);
      expect(mails).toEqual([]);
    });

    it("T4.7 a customer with 3 active requests cannot start a fourth one", async () => {
      const slots = await freeSlots(1);
      for (const [index, carId] of [1, 2, 3].entries()) {
        const res = await request(app).post("/api/v1/purchase-requests")
          .send(purchaseBody({ carId, appointmentDatetime: slots[index], clientEmail: "Elena.Ruiz@Example.com" }));
        expect(res.status).toBe(201);
      }

      await query("UPDATE cars SET status = 'Available' WHERE car_id = 4");
      const fourth = await request(app).post("/api/v1/purchase-requests")
        .send(purchaseBody({ carId: 4, appointmentDatetime: slots[3] }));

      expect(fourth.status).toBe(409);
      expect(fourth.body.error).toContain("3 requests in progress");
    });

    it("answers 409 when the customer already has an appointment at that time", async () => {
      const [slot] = await freeSlots(1);
      expect((await request(app).post("/api/v1/purchase-requests").send(purchaseBody({ appointmentDatetime: slot }))).status).toBe(201);

      const res = await request(app).post("/api/v1/purchase-requests").send(purchaseBody({ carId: 2, appointmentDatetime: slot }));

      expect(res.status).toBe(409);
      expect((await one("SELECT status FROM cars WHERE car_id = 2"))["status"]).toBe("Available");
    });

    it("answers 503 when there are no employees to take the request", async () => {
      await query("UPDATE staff SET role = 'Manager' WHERE staff_id IN (2, 3)");
      const [slot] = await freeSlots(1);

      const res = await request(app).post("/api/v1/purchase-requests").send(purchaseBody({ appointmentDatetime: slot }));

      expect(res.status).toBe(503);
      expect((await one("SELECT status FROM cars WHERE car_id = 1"))["status"]).toBe("Available");
    });
  });

  describe("US-10 offer my car for sale: POST /sale-offers", () => {
    it("estimates from cars of the same brand, model and year, with its breakdown", async () => {
      const res = await request(app).post("/api/v1/sale-offers/estimate").send(offeredCar);

      // 245,000 - 15 % margin; 45,000 km is below the 90,000 expected for 6 years.
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ estimatedPrice: 208_250, label: "Estimated – subject to inspection" });
      expect(res.body.breakdown).toMatchObject({ basePrice: 245_000, isEstimate: true, totalDiscounts: 36_750 });
      expect((await one("SELECT COUNT(*) AS n FROM cars"))["n"]).toBe(8);
    });

    it("refuses a price sent by the browser", async () => {
      const res = await request(app).post("/api/v1/sale-offers/estimate").send({ ...offeredCar, estimatedPrice: 999_999 });
      expect(res.status).toBe(400);
    });

    it("T4.8 without accepting the estimate answers 400 and creates nothing", async () => {
      const res = await request(app).post("/api/v1/sale-offers").send(await offerBody({ acceptEstimate: false }));

      expect(res.status).toBe(400);
      expect((await one("SELECT COUNT(*) AS n FROM cars"))["n"]).toBe(8);
      expect((await one("SELECT COUNT(*) AS n FROM trades"))["n"]).toBe(2);
    });

    it("T4.9 with 2 photos answers 400", async () => {
      const res = await request(app).post("/api/v1/sale-offers").send(await offerBody({ photos: [JPG, PNG] }));
      expect(res.status).toBe(400);
      expect(res.body.error).toContain("between 3 and 10 photos");
    });

    it("T4.10 an .exe renamed as .jpg answers 400", async () => {
      const exe = "data:image/jpeg;base64," + Buffer.from("MZ this program cannot be run in DOS mode").toString("base64");
      const res = await request(app).post("/api/v1/sale-offers").send(await offerBody({ photos: [JPG, PNG, exe] }));

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("real JPG or PNG");
    });

    it("T4.11 a 6 MB photo answers 413", async () => {
      const big = Buffer.alloc(6 * 1024 * 1024, 1);
      big.set([0xff, 0xd8, 0xff, 0xe0]);
      const res = await request(app).post("/api/v1/sale-offers")
        .send(await offerBody({ photos: [JPG, PNG, "data:image/jpeg;base64," + big.toString("base64")] }));

      expect(res.status).toBe(413);
      expect((await one("SELECT COUNT(*) AS n FROM cars"))["n"]).toBe(8);
    });

    it("T4.12 a valid offer creates the car (hidden from the catalog), the Sale trade and 5 documents", async () => {
      const body = await offerBody({ plates: "ags-555-x" });
      const res = await request(app).post("/api/v1/sale-offers").send(body);
      await flushMailQueue();

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: "In progress", estimatedPrice: 208_250, label: "Estimated – subject to inspection" });
      expect(res.body.documents).toHaveLength(5);

      const car = await one("SELECT * FROM cars WHERE car_id = ?", [res.body.carId]);
      expect(car).toMatchObject({ status: "Pending evaluation", base_price: null, sale_price: null, plates: "AGS-555-X" });
      const photos = (typeof car["photos"] === "string" ? JSON.parse(car["photos"]) : car["photos"]) as string[];
      expect(photos).toHaveLength(3);
      expect(await readdir(PHOTOS_DIR)).toHaveLength(3);
      for (const path of photos) expect(path).toMatch(/[0-9a-f-]{36}\.(jpg|png)$/);

      const trade = await one("SELECT * FROM trades WHERE trade_id = ?", [res.body.tradeId]);
      expect(trade).toMatchObject({ trade_type: "Sale", status: "In progress", price: null, payment_method: null, reserved_until: null });
      expect(Number(trade["estimated_price"])).toBe(208_250);
      const documents = await query("SELECT document_type, status FROM documents WHERE trade_id = ?", [res.body.tradeId]);
      expect(documents.map((d) => d["status"])).toEqual(["Pending", "Pending", "Pending", "Pending", "Pending"]);
      expect(await query("SELECT * FROM price_breakdowns WHERE trade_id = ?", [res.body.tradeId])).toHaveLength(1);

      const catalog = await request(app).get("/api/v1/cars?search=Corolla");
      expect(catalog.status).toBe(200);
      expect(JSON.stringify(catalog.body)).not.toContain(`"id":${res.body.carId}`);

      expect(mails.map((m) => m.to)).toEqual(["pablo.soto@example.com", "ana.torres@carweb.test"]);
      expect(mails[0]?.text).toContain("Estimated – subject to inspection: $208,250.00 MXN");
    });

    it("T4.13 a VIN that already exists answers 409 and the saved photos are deleted", async () => {
      const res = await request(app).post("/api/v1/sale-offers").send(await offerBody({ vin: "3TMCZ5AN1LM000001" }));

      expect(res.status).toBe(409);
      expect(res.body.error).toContain("VIN");
      expect(await readdir(PHOTOS_DIR)).toEqual([]);
      expect((await one("SELECT COUNT(*) AS n FROM cars"))["n"]).toBe(8);
    });

    it("T4.14 estimating a car without similar cars answers 422 and emails the managers", async () => {
      const res = await request(app).post("/api/v1/sale-offers/estimate").send({ ...offeredCar, brand: "Lada", model: "Niva" });
      await flushMailQueue();

      expect(res.status).toBe(422);
      expect(mails.map((m) => m.to)).toEqual(["maria.lopez@carweb.test"]);
      expect(mails[0]?.subject).toContain("Lada Niva 2020");
    });

    it("T4.15 every saved breakdown adds up and its final price is positive", async () => {
      const [slot] = await freeSlots(1);
      const purchase = await request(app).post("/api/v1/purchase-requests")
        .send(purchaseBody({ appointmentDatetime: slot, paymentMethod: "Financing" }));
      expect(purchase.status).toBe(201);
      expect((await request(app).post("/api/v1/sale-offers").send(await offerBody())).status).toBe(201);

      const rows = await query(
        `SELECT trade_id, final_price,
                ROUND(base_price + mileage_adjustment + damage_adjustment + charges - discounts, 2) AS computed
           FROM price_breakdowns`,
      );
      expect(rows).toHaveLength(4);
      for (const row of rows) {
        expect(Number(row["computed"])).toBe(Number(row["final_price"]));
        expect(Number(row["final_price"])).toBeGreaterThan(0);
      }
    });
  });
});
