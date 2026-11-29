/**
 * Flow 6 (US-17, US-18, US-19) against a real MySQL database: carweb_test_flow6, its own copy of
 * sql/schema.sql + sql/seed.sql (flow 4 uses carweb_test, and the suites run in parallel).
 * Skipped when MySQL cannot be reached with the credentials of backend/.env.
 */
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import jwt from "jsonwebtoken";
import request from "supertest";
import type { RowDataPacket } from "mysql2/promise";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { canUseTestDatabase, createTestDatabase, dropTestDatabase, resetTestData, testConnection } from "./support/testDatabase.js";

const DB = "carweb_test_flow6";

// Must run before the app is imported: the pool reads DB_NAME and the services read the folders.
const FOLDERS = await vi.hoisted(async () => {
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  process.env["DB_NAME"] = "carweb_test_flow6";
  process.env["JWT_SECRET"] ??= "carweb-test-secret";
  const photos = await mkdtemp(join(tmpdir(), "carweb-photos-"));
  const storage = await mkdtemp(join(tmpdir(), "carweb-storage-"));
  process.env["PHOTOS_FOLDER"] = photos;
  process.env["STORAGE_FOLDER"] = storage;
  return { photos, storage };
});

import { pool } from "../src/conf/dbConnection.js";
import { releaseExpiredReservations } from "../src/jobs/reservationExpiry.job.js";
import { MySqlTradeRepository } from "../src/repositories/trade.repository.js";
import { TradeClosingRepository } from "../src/repositories/tradeClosing.repository.js";
import { AppRoutes } from "../src/routes/index.js";
import { Server } from "../src/server.js";
import { contractPdf } from "../src/services/contract.service.js";
import { localYear } from "../src/services/counter.service.js";
import { flushMailQueue, LogMailer, setMailer, type MailMessage } from "../src/services/mailer.js";

const dbReady = await canUseTestDatabase();
if (!dbReady) console.warn(`[flow6] MySQL is not reachable: skipping the integration tests on ${DB}`);

const mails: MailMessage[] = [];
let app: Server["server"];

async function query<T extends RowDataPacket>(sql: string, params: unknown[] = []): Promise<T[]> {
  const conn = await testConnection(DB);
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

const token = (role: "employee" | "manager", staffId: number) =>
  jwt.sign({ role }, process.env["JWT_SECRET"] ?? "carweb-test-secret", { subject: String(staffId) });
const EMPLOYEE = () => `Bearer ${token("employee", 2)}`;
const MANAGER = () => `Bearer ${token("manager", 1)}`;

// The seed already used CT-2026-0001/0002 and RC-2026-0001/0002, so 2026 continues from 3.
const YEAR = localYear();
const FIRST = YEAR === 2026 ? 3 : 1;
const number = (prefix: "CT" | "RC", offset = 0) => `${prefix}-${YEAR}-${String(FIRST + offset).padStart(4, "0")}`;

const JPG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");

/** A purchase request made through the API (flow 4): the car stays Reserved. */
async function purchaseTrade(carId = 1, email = "elena.ruiz@example.com"): Promise<{ tradeId: number; appointmentId: number }> {
  const slots = await request(app).get(`/api/v1/purchase-requests/slots?carId=${carId}`);
  const res = await request(app).post("/api/v1/purchase-requests").send({
    carId, paymentMethod: "Cash", clientName: "Elena Ruiz", clientPhone: "449 300 4004", clientEmail: email,
    appointmentDatetime: slots.body.slots[0],
  });
  expect(res.status).toBe(201);
  return { tradeId: res.body.tradeId, appointmentId: res.body.appointmentId };
}

/** A sale offer made through the API (flow 4): the customer's car is Pending evaluation. */
async function saleTrade(): Promise<{ tradeId: number; carId: number }> {
  const slots = await request(app).get("/api/v1/purchase-requests/slots?carId=2");
  const appointment = await request(app).post("/api/v1/appointments").send({
    clientName: "Pablo Soto", clientPhone: "4493005005", clientEmail: "pablo.soto@example.com",
    appointmentType: "Sale evaluation", appointmentDatetime: slots.body.slots[0],
  });
  expect(appointment.status).toBe(201);
  const res = await request(app).post("/api/v1/sale-offers").send({
    brand: "Toyota", model: "Corolla", year: 2020, version: "LE", mileage: 45_000, fuelType: "Gasoline",
    transmission: "Automatic", color: "Blue", vin: "1HGBH41JXMN109186", plates: null,
    appointmentId: appointment.body.data.appointmentId, token: appointment.body.data.manageToken,
    photos: [JPG, JPG, JPG], acceptEstimate: true,
  });
  expect(res.status).toBe(201);
  return { tradeId: res.body.tradeId, carId: res.body.carId };
}

const INSPECTION = { mechanicalCondition: "Good", exteriorCondition: "Good", interiorCondition: "Fair", result: "Fit for sale" };

/** Minimal flow 5: inspection, every document received and the appointment attended. */
async function prepare(tradeId: number, { result = "Fit for sale", documents = true } = {}) {
  expect((await request(app).post(`/api/v1/trades/${tradeId}/inspection`).set("Authorization", EMPLOYEE()).send({ ...INSPECTION, result })).status).toBe(201);
  if (documents) {
    const review = await request(app).get(`/api/v1/trades/${tradeId}`).set("Authorization", EMPLOYEE());
    for (const d of review.body.documents) {
      const res = await request(app).patch(`/api/v1/trades/${tradeId}/documents`).set("Authorization", EMPLOYEE())
        .send({ documentType: d.documentType, status: "Received" });
      expect(res.status).toBe(200);
    }
  }
  expect((await request(app).patch(`/api/v1/trades/${tradeId}/appointment/complete`).set("Authorization", EMPLOYEE())).status).toBe(200);
}

async function calculatedPrice(tradeId: number): Promise<number> {
  return Number((await one("SELECT final_price FROM price_breakdowns WHERE trade_id = ?", [tradeId]))["final_price"]);
}

async function register(tradeId: number, body: Record<string, unknown> = {}) {
  return request(app).post(`/api/v1/trades/${tradeId}/register`).set("Authorization", EMPLOYEE())
    .send({ price: await calculatedPrice(tradeId), paymentMethod: "Bank transfer", paymentReference: "SPEI-889911234", ...body });
}

/** A trade already registered and waiting for the manager. */
async function pending(kind: "Purchase" | "Sale" = "Purchase", result = "Fit for sale") {
  const trade = kind === "Purchase" ? await purchaseTrade() : await saleTrade();
  await prepare(trade.tradeId, { result });
  expect((await register(trade.tradeId)).status).toBe(200);
  return trade;
}

const approve = (tradeId: number, body: Record<string, unknown> = {}, auth = MANAGER()) =>
  request(app).post(`/api/v1/trades/${tradeId}/approve`).set("Authorization", auth).send(body);

const counter = async (name: "contract" | "receipt") =>
  Number((await one("SELECT last_number FROM document_counters WHERE counter_name = ? AND counter_year = ?", [name, YEAR]).catch(() => ({ last_number: 0 })))["last_number"]);

const contractFiles = async () => (await readdir(join(FOLDERS.storage, "contracts")).catch(() => [])).sort();

describe.skipIf(!dbReady)("Flow 6 on MySQL (carweb_test_flow6)", () => {
  beforeAll(async () => {
    await createTestDatabase(DB);
    app = new Server({ port: 0, routes: AppRoutes.router }).server;
  }, 60_000);

  beforeEach(async () => {
    await resetTestData(DB);
    await rm(join(FOLDERS.storage, "contracts"), { recursive: true, force: true });
    mails.length = 0;
    setMailer({ send: async (m) => void mails.push(m) });
  }, 30_000);

  afterEach(() => {
    vi.restoreAllMocks();
    setMailer(new LogMailer());
  });

  afterAll(async () => {
    await pool.end();
    await dropTestDatabase(DB);
    await rm(FOLDERS.photos, { recursive: true, force: true });
    await rm(FOLDERS.storage, { recursive: true, force: true });
  });

  describe("minimal flow 5: inspection, documents and the attended appointment", () => {
    it("records them only for a trade in progress, and only for the staff", async () => {
      const { tradeId, appointmentId } = await purchaseTrade();
      expect((await request(app).post(`/api/v1/trades/${tradeId}/inspection`).send(INSPECTION)).status).toBe(401);
      expect((await request(app).post(`/api/v1/trades/${tradeId}/inspection`).set("Authorization", EMPLOYEE()).send({ ...INSPECTION, result: "Great" })).status).toBe(400);
      expect((await request(app).post(`/api/v1/trades/${tradeId}/inspection`).set("Authorization", EMPLOYEE()).send({ ...INSPECTION, extra: 1 })).status).toBe(400);

      await prepare(tradeId);
      expect((await one("SELECT status FROM appointments WHERE appointment_id = ?", [appointmentId]))["status"]).toBe("Completed");
      expect((await one("SELECT COUNT(*) AS n FROM documents WHERE trade_id = ? AND status = 'Received' AND received_date IS NOT NULL", [tradeId]))["n"]).toBe(2);
      // Attended twice, or a document the purchase does not require.
      expect((await request(app).patch(`/api/v1/trades/${tradeId}/appointment/complete`).set("Authorization", EMPLOYEE())).status).toBe(409);
      expect((await request(app).patch(`/api/v1/trades/${tradeId}/documents`).set("Authorization", EMPLOYEE()).send({ documentType: "No-debt proof", status: "Received" })).status).toBe(404);

      await register(tradeId);
      expect((await request(app).post(`/api/v1/trades/${tradeId}/inspection`).set("Authorization", EMPLOYEE()).send(INSPECTION)).status).toBe(409);
    });
  });

  describe("US-17 + US-18: POST /trades/:id/register", () => {
    it("T6.1 lists everything missing (inspection and a pending document) and changes nothing", async () => {
      const { tradeId } = await purchaseTrade();
      await request(app).patch(`/api/v1/trades/${tradeId}/documents`).set("Authorization", EMPLOYEE()).send({ documentType: "Official ID", status: "Received" });

      const res = await register(tradeId);
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual(["inspection", "document:Proof of address"]);
      expect(await one("SELECT status, payment_reference, registered_at FROM trades WHERE trade_id = ?", [tradeId]))
        .toMatchObject({ status: "In progress", payment_reference: null, registered_at: null });
      expect(await contractFiles()).toEqual([]);
    });

    it("T6.2 registers a complete trade: Pending approval, contract with its PDF, email to the managers", async () => {
      const { tradeId } = await purchaseTrade();
      await prepare(tradeId);
      await flushMailQueue();
      mails.length = 0; // the emails of flow 4 (the purchase request)

      const res = await register(tradeId);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ contractNumber: number("CT"), contractUrl: `/api/v1/trades/${tradeId}/contract` });
      expect(res.body.trade).toMatchObject({ status: "Pending approval", paymentMethod: "Bank transfer", paymentReference: "SPEI-889911234", priceOverride: false, missing: [] });
      expect(await one("SELECT status, registered_at IS NOT NULL AS registered FROM trades WHERE trade_id = ?", [tradeId])).toMatchObject({ status: "Pending approval", registered: 1 });
      expect(await one("SELECT contract_number, pdf_path FROM contracts WHERE trade_id = ?", [tradeId]))
        .toMatchObject({ contract_number: number("CT"), pdf_path: `contracts/${number("CT")}.pdf` });
      expect(await contractFiles()).toEqual([`${number("CT")}.pdf`]);

      await flushMailQueue();
      expect(mails.map((m) => m.to)).toEqual(["maria.lopez@carweb.test"]);
      expect(mails[0]?.subject).toContain("pending approval");
      expect(mails[0]?.text).toContain(number("CT"));
      expect(mails[0]?.text).toContain("****1234");
      expect(mails[0]?.text).not.toContain("SPEI-889911234");
    });

    it("rejects invalid data with 400 and a trade that is not in progress with 409", async () => {
      const { tradeId } = await purchaseTrade();
      await prepare(tradeId);
      for (const body of [{ price: 0 }, { price: 100.123 }, { paymentMethod: "Crypto" }, { paymentReference: "ab" }, { extra: true }]) {
        expect((await register(tradeId, body)).status).toBe(400);
      }
      expect((await register(tradeId)).status).toBe(200);
      expect((await register(tradeId)).status).toBe(409);
      const missing = await request(app).post("/api/v1/trades/999/register").set("Authorization", EMPLOYEE())
        .send({ price: 1000, paymentMethod: "Cash", paymentReference: "REF-1" });
      expect(missing.status).toBe(404);
    });

    it("T6.3 two trades registered at the same time get different, consecutive numbers", async () => {
      const a = await purchaseTrade(1, "elena.ruiz@example.com");
      const b = await purchaseTrade(3, "omar.diaz@example.com");
      await prepare(a.tradeId);
      await prepare(b.tradeId);

      const [ra, rb] = await Promise.all([register(a.tradeId), register(b.tradeId)]);
      expect([ra.status, rb.status]).toEqual([200, 200]);
      expect([ra.body.contractNumber, rb.body.contractNumber].sort()).toEqual([number("CT"), number("CT", 1)]);
    });

    it("T6.4 a price different from the calculated one is flagged and logged with both prices", async () => {
      const { tradeId } = await purchaseTrade();
      await prepare(tradeId);
      const calculated = await calculatedPrice(tradeId);
      await flushMailQueue();
      mails.length = 0;
      const log = vi.spyOn(console, "log").mockImplementation(() => {});

      const res = await register(tradeId, { price: calculated - 5000 });
      expect(res.status).toBe(200);
      expect((await one("SELECT price_override, price FROM trades WHERE trade_id = ?", [tradeId]))["price_override"]).toBe(1);
      const line = log.mock.calls.map((c) => String(c[0])).find((l) => l.includes('"trade.registered"'));
      expect(JSON.parse(line ?? "{}")).toMatchObject({ tradeId, calculatedPrice: calculated, agreedPrice: calculated - 5000, employeeId: 2 });
      await flushMailQueue();
      expect(mails[0]?.subject).toContain("negotiated price");
    });

    it("T6.5 a pdfkit failure answers 503 and leaves no trade change, no contract, no number used, no file", async () => {
      const { tradeId } = await purchaseTrade();
      await prepare(tradeId);
      const before = await counter("contract");
      vi.spyOn(contractPdf, "render").mockRejectedValue(new Error("pdfkit failed"));

      const res = await register(tradeId);
      expect(res.status).toBe(503);
      expect(res.body.error).toBe("The contract could not be generated, try again.");
      expect((await one("SELECT status FROM trades WHERE trade_id = ?", [tradeId]))["status"]).toBe("In progress");
      expect(await query("SELECT * FROM contracts WHERE trade_id = ?", [tradeId])).toHaveLength(0);
      expect(await counter("contract")).toBe(before);
      expect(await contractFiles()).toEqual([]);

      // The retry works and takes the number that was not used.
      vi.restoreAllMocks();
      expect((await register(tradeId)).body.contractNumber).toBe(number("CT"));
    });

    it("T6.5b a PDF that takes more than 5 s is cancelled with 503", async () => {
      const { tradeId } = await purchaseTrade();
      await prepare(tradeId);
      vi.spyOn(contractPdf, "render").mockImplementation(() => new Promise(() => {}));

      const res = await register(tradeId);
      expect(res.status).toBe(503);
      expect((await one("SELECT status FROM trades WHERE trade_id = ?", [tradeId]))["status"]).toBe("In progress");
    }, 15_000);

    it("T6.6 regenerating keeps the number and updates generated_at", async () => {
      const { tradeId } = await pending();
      await query("UPDATE contracts SET generated_at = '2026-01-01 00:00:00' WHERE trade_id = ?", [tradeId]);

      const res = await request(app).post(`/api/v1/trades/${tradeId}/contract`).set("Authorization", EMPLOYEE());
      expect(res.status).toBe(200);
      expect(res.body.contractNumber).toBe(number("CT"));
      expect(res.body.generatedAt).not.toBe("2026-01-01 00:00:00");
      expect(await contractFiles()).toEqual([`${number("CT")}.pdf`]);
      expect(await counter("contract")).toBe(FIRST);

      // Without a contract yet (409) and once the trade is closed (409).
      const other = await purchaseTrade(3, "omar.diaz@example.com");
      expect((await request(app).post(`/api/v1/trades/${other.tradeId}/contract`).set("Authorization", EMPLOYEE())).status).toBe(409);
      await approve(tradeId);
      expect((await request(app).post(`/api/v1/trades/${tradeId}/contract`).set("Authorization", EMPLOYEE())).status).toBe(409);
    });

    it("T6.7 downloading the contract needs a session; with one it is a private PDF", async () => {
      const { tradeId } = await pending();
      expect((await request(app).get(`/api/v1/trades/${tradeId}/contract`)).status).toBe(401);

      const res = await request(app).get(`/api/v1/trades/${tradeId}/contract`).set("Authorization", EMPLOYEE()).buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on("data", (c: Buffer) => chunks.push(c));
          response.on("end", () => done(null, Buffer.concat(chunks)));
        });
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("application/pdf");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect((res.body as Buffer).subarray(0, 4).toString("latin1")).toBe("%PDF");
      expect((res.body as Buffer).toString("latin1")).toContain(number("CT"));

      // The seed's contracts have no file, and a trade without contract has nothing to download.
      expect((await request(app).get("/api/v1/trades/1/contract").set("Authorization", EMPLOYEE())).status).toBe(404);
      const other = await purchaseTrade(3, "omar.diaz@example.com");
      expect((await request(app).get(`/api/v1/trades/${other.tradeId}/contract`).set("Authorization", EMPLOYEE())).status).toBe(404);
    });
  });

  describe("US-19: POST /trades/:id/approve", () => {
    it("T6.8 approving a purchase: Completed, car Sold, one Out/Sale movement, receipt and emails", async () => {
      const { tradeId } = await pending();
      const price = Number((await one("SELECT price FROM trades WHERE trade_id = ?", [tradeId]))["price"]);
      await flushMailQueue();
      mails.length = 0;

      const res = await approve(tradeId);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ receiptNumber: number("RC"), amount: price });
      expect(res.body.issueDate).toMatch(/^\d{4}-\d{2}-\d{2} /);
      expect(await one("SELECT status, is_active, manager_id, decided_at IS NOT NULL AS decided FROM trades WHERE trade_id = ?", [tradeId]))
        .toMatchObject({ status: "Completed", is_active: 0, manager_id: 1, decided: 1 });
      expect(await one("SELECT status, inventory_status FROM cars WHERE car_id = 1")).toMatchObject({ status: "Sold", inventory_status: "Out of stock" });
      expect(await query("SELECT movement_type, reason, manager_id FROM stock_movements WHERE car_id = 1")).toEqual([
        expect.objectContaining({ movement_type: "Out", reason: "Sale", manager_id: 1 }),
      ]);
      expect(await one("SELECT receipt_number, amount FROM receipts WHERE trade_id = ?", [tradeId])).toMatchObject({ receipt_number: number("RC"), amount: price.toFixed(2) });

      await flushMailQueue();
      expect(mails.map((m) => m.to).sort()).toEqual(["ana.torres@carweb.test", "elena.ruiz@example.com"]);
      expect(mails.find((m) => m.to === "elena.ruiz@example.com")?.text).toContain(number("RC"));
    });

    it("T6.9 approving a sale with salePrice puts the customer's car in the catalog", async () => {
      const { tradeId, carId } = await pending("Sale");
      const price = Number((await one("SELECT price FROM trades WHERE trade_id = ?", [tradeId]))["price"]);

      const res = await approve(tradeId, { salePrice: 239_900 });
      expect(res.status).toBe(200);
      expect(await one("SELECT status, inventory_status, purchase_price, sale_price, base_price FROM cars WHERE car_id = ?", [carId]))
        .toMatchObject({ status: "Available", inventory_status: "In stock", purchase_price: price.toFixed(2), sale_price: "239900.00", base_price: "239900.00" });
      expect(await query("SELECT movement_type, reason FROM stock_movements WHERE car_id = ?", [carId])).toEqual([
        expect.objectContaining({ movement_type: "In", reason: "Purchase" }),
      ]);
      expect((await request(app).get(`/api/v1/cars/${carId}`)).body).toMatchObject({ isAvailable: true });
    });

    it("T6.10 approving a sale without salePrice answers 400 and changes nothing", async () => {
      const { tradeId, carId } = await pending("Sale");
      const res = await approve(tradeId);
      expect(res.status).toBe(400);
      expect((await one("SELECT status FROM trades WHERE trade_id = ?", [tradeId]))["status"]).toBe("Pending approval");
      expect((await one("SELECT status FROM cars WHERE car_id = ?", [carId]))["status"]).toBe("Pending evaluation");
      expect(await query("SELECT * FROM receipts WHERE trade_id = ?", [tradeId])).toHaveLength(0);
    });

    it("T6.11 a sale whose last inspection said 'Spare parts only' goes to spare parts, not to the catalog", async () => {
      const { tradeId, carId } = await pending("Sale", "Spare parts only");
      expect((await approve(tradeId)).status).toBe(200);
      expect((await one("SELECT status FROM cars WHERE car_id = ?", [carId]))["status"]).toBe("Spare parts");
      expect((await request(app).get(`/api/v1/cars/${carId}`)).body).toMatchObject({ isAvailable: false });
    });

    it("T6.12 a failure while saving the receipt rolls everything back", async () => {
      const { tradeId } = await pending();
      const before = await counter("receipt");
      vi.spyOn(TradeClosingRepository.prototype, "insertReceipt").mockRejectedValue(new Error("receipt insert failed"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      expect((await approve(tradeId)).status).toBe(500);
      expect(await one("SELECT status, is_active, manager_id FROM trades WHERE trade_id = ?", [tradeId])).toMatchObject({ status: "Pending approval", is_active: 1, manager_id: null });
      expect((await one("SELECT status FROM cars WHERE car_id = 1"))["status"]).toBe("Reserved");
      expect(await query("SELECT * FROM stock_movements WHERE car_id = 1")).toHaveLength(0);
      expect(await query("SELECT * FROM receipts WHERE trade_id = ?", [tradeId])).toHaveLength(0);
      expect(await counter("receipt")).toBe(before);
    });

    it("T6.13 without payment reference, or without contract, it cannot be approved (409)", async () => {
      const { tradeId } = await pending();
      await query("UPDATE trades SET payment_reference = NULL WHERE trade_id = ?", [tradeId]);
      const res = await approve(tradeId);
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual(["paymentReference"]);

      await query("UPDATE trades SET payment_reference = 'REF-1' WHERE trade_id = ?", [tradeId]);
      await query("DELETE FROM contracts WHERE trade_id = ?", [tradeId]);
      expect((await approve(tradeId)).body.missing).toEqual(["contract"]);
    });

    it("T6.14 an employee cannot approve, reject or return (403)", async () => {
      const { tradeId } = await pending();
      expect((await approve(tradeId, {}, EMPLOYEE())).status).toBe(403);
      expect((await request(app).post(`/api/v1/trades/${tradeId}/reject`).set("Authorization", EMPLOYEE()).send({ reason: "Not a valid reason here" })).status).toBe(403);
      expect((await request(app).post(`/api/v1/trades/${tradeId}/return`).set("Authorization", EMPLOYEE()).send({ comments: "Please check the price" })).status).toBe(403);
      expect((await approve(tradeId, {}, "")).status).toBe(401);
      expect((await one("SELECT status FROM trades WHERE trade_id = ?", [tradeId]))["status"]).toBe("Pending approval");
    });

    it("T6.15 two managers approving at once: one 200, one 409, a single receipt and movement", async () => {
      const { tradeId } = await pending();
      await query("INSERT INTO staff (staff_id, name, phone, email, password_hash, role) VALUES (4, 'Raul Ibarra', '4491000004', 'raul.ibarra@carweb.test', 'x', 'Manager')");

      const results = await Promise.all([approve(tradeId), approve(tradeId, {}, `Bearer ${token("manager", 4)}`)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await query("SELECT * FROM receipts WHERE trade_id = ?", [tradeId])).toHaveLength(1);
      expect(await query("SELECT * FROM stock_movements WHERE car_id = 1")).toHaveLength(1);
    });

    it("T6.16 approving a trade already Completed answers 409", async () => {
      const { tradeId } = await pending();
      expect((await approve(tradeId)).status).toBe(200);
      expect((await approve(tradeId)).status).toBe(409);
      expect((await approve(1)).status).toBe(409); // seed: trade 1 is Completed
      expect((await approve(999)).status).toBe(404);
    });
  });

  describe("US-19 reject and return, US-17 cancel", () => {
    it("T6.17 rejecting needs a reason; a rejected purchase gives the car back, with no receipt or movement", async () => {
      const { tradeId } = await pending();
      const reject = (body: object) => request(app).post(`/api/v1/trades/${tradeId}/reject`).set("Authorization", MANAGER()).send(body);
      expect((await reject({})).status).toBe(400);
      expect((await reject({ reason: "too short" })).status).toBe(400);

      await flushMailQueue();
      mails.length = 0;
      const res = await reject({ reason: "The customer's ID does not match the contract." });
      expect(res.status).toBe(200);
      expect(res.body.trade).toMatchObject({ status: "Rejected", isActive: false, rejectionReason: "The customer's ID does not match the contract.", managerId: 1 });
      expect((await one("SELECT status FROM cars WHERE car_id = 1"))["status"]).toBe("Available");
      expect(await query("SELECT * FROM receipts WHERE trade_id = ?", [tradeId])).toHaveLength(0);
      expect(await query("SELECT * FROM stock_movements WHERE car_id = 1")).toHaveLength(0);
      await flushMailQueue();
      expect(mails.map((m) => m.to).sort()).toEqual(["ana.torres@carweb.test", "elena.ruiz@example.com"]);
    });

    it("a rejected sale leaves the customer's car out of stock and out of the catalog", async () => {
      const { tradeId, carId } = await pending("Sale");
      const res = await request(app).post(`/api/v1/trades/${tradeId}/reject`).set("Authorization", MANAGER()).send({ reason: "The car has a theft report." });
      expect(res.status).toBe(200);
      expect(await one("SELECT status, inventory_status FROM cars WHERE car_id = ?", [carId])).toMatchObject({ status: "Pending evaluation", inventory_status: "Out of stock" });
    });

    it("T6.18 return with comments, register again: same contract number and comments cleared", async () => {
      const { tradeId } = await pending();
      const ret = await request(app).post(`/api/v1/trades/${tradeId}/return`).set("Authorization", MANAGER()).send({ comments: "Please attach the bank transfer reference." });
      expect(ret.status).toBe(200);
      expect(ret.body.trade).toMatchObject({ status: "In progress", managerComments: "Please attach the bank transfer reference." });
      expect((await request(app).post(`/api/v1/trades/${tradeId}/return`).set("Authorization", MANAGER()).send({ comments: "Second time in a row" })).status).toBe(409);

      const again = await register(tradeId, { paymentReference: "SPEI-0000777" });
      expect(again.status).toBe(200);
      expect(again.body.contractNumber).toBe(number("CT"));
      expect(again.body.trade).toMatchObject({ status: "Pending approval", managerComments: null, paymentReference: "SPEI-0000777" });
      expect(await query("SELECT * FROM contracts WHERE trade_id = ?", [tradeId])).toHaveLength(1);
      expect(await counter("contract")).toBe(FIRST);
    });

    it("T6.19 cancelling needs a reason; a cancelled purchase frees the car and keeps the appointment", async () => {
      const { tradeId, appointmentId } = await purchaseTrade();
      const cancel = (body: object) => request(app).post(`/api/v1/trades/${tradeId}/cancel`).set("Authorization", EMPLOYEE()).send(body);
      expect((await cancel({})).status).toBe(400);

      const res = await cancel({ reason: "The customer changed their mind." });
      expect(res.status).toBe(200);
      expect(await one("SELECT status, is_active, cancel_reason FROM trades WHERE trade_id = ?", [tradeId]))
        .toMatchObject({ status: "Cancelled", is_active: 0, cancel_reason: "The customer changed their mind." });
      expect((await one("SELECT status FROM cars WHERE car_id = 1"))["status"]).toBe("Available");
      expect((await one("SELECT status FROM appointments WHERE appointment_id = ?", [appointmentId]))["status"]).toBe("Pending");
      await flushMailQueue();
      expect(mails.at(-1)?.to).toBe("elena.ruiz@example.com");
    });

    it("T6.20 a trade Pending approval cannot be cancelled (409)", async () => {
      const { tradeId } = await pending();
      expect((await request(app).post(`/api/v1/trades/${tradeId}/cancel`).set("Authorization", EMPLOYEE()).send({ reason: "The customer changed their mind." })).status).toBe(409);
    });

    it("T6.21 the 72-hour job does not cancel a returned trade whose appointment was attended", async () => {
      const { tradeId } = await pending();
      await request(app).post(`/api/v1/trades/${tradeId}/return`).set("Authorization", MANAGER()).send({ comments: "Please check the payment reference." });
      // The reservation is over (CHECK: reserved_until within 72 h of trade_date).
      await query("UPDATE trades SET trade_date = NOW() - INTERVAL 80 HOUR, reserved_until = NOW() - INTERVAL 10 HOUR WHERE trade_id = ?", [tradeId]);

      expect(await releaseExpiredReservations(new MySqlTradeRepository(pool))).toEqual([]);
      expect((await one("SELECT status FROM trades WHERE trade_id = ?", [tradeId]))["status"]).toBe("In progress");
    });
  });

  describe("GET /trades and GET /trades/:id", () => {
    it("lists by status and by employee, flags the negotiated price, and validates the filters", async () => {
      const { tradeId } = await purchaseTrade();
      await prepare(tradeId);
      await register(tradeId, { price: (await calculatedPrice(tradeId)) - 1000 });

      const list = await request(app).get("/api/v1/trades?status=Pending%20approval").set("Authorization", MANAGER());
      expect(list.status).toBe(200);
      expect(list.body.trades).toEqual([expect.objectContaining({ tradeId, priceOverride: true, clientName: "Elena Ruiz", status: "Pending approval" })]);
      const mine = await request(app).get("/api/v1/trades?assignedToMe=true").set("Authorization", `Bearer ${token("employee", 3)}`);
      expect(mine.body.trades.every((t: { employeeId: number }) => t.employeeId === 3)).toBe(true);
      expect((await request(app).get("/api/v1/trades?status=Done").set("Authorization", MANAGER())).status).toBe(400);
      expect((await request(app).get("/api/v1/trades?assignedToMe=yes").set("Authorization", MANAGER())).status).toBe(400);
      expect((await request(app).get("/api/v1/trades")).status).toBe(401);
    });

    it("shows the full review: customer, car, checklist, inspection, contract and receipt", async () => {
      const { tradeId } = await pending();
      await approve(tradeId);
      const res = await request(app).get(`/api/v1/trades/${tradeId}`).set("Authorization", EMPLOYEE());
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        appointment: { clientName: "Elena Ruiz", clientEmail: "elena.ruiz@example.com" },
        car: { vin: "3TMCZ5AN1LM000001", plates: "AGS-101-A", status: "Sold" },
        requirements: [
          { requirement: "inspection", met: true },
          { requirement: "document:Official ID", met: true },
          { requirement: "document:Proof of address", met: true },
          { requirement: "price_breakdown", met: true },
          { requirement: "vin", met: true },
        ],
        latestInspection: { result: "Fit for sale" },
        contract: { contractNumber: number("CT"), hasPdf: true },
        receipt: { receiptNumber: number("RC") },
      });
      const pdf = await readFile(join(FOLDERS.storage, "contracts", `${number("CT")}.pdf`));
      expect(pdf.subarray(0, 4).toString("latin1")).toBe("%PDF");
    });
  });
});
