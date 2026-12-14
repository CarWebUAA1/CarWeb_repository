import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, mkdir, rename, rm } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import PDFDocument from "pdfkit";
import { pool } from "../conf/dbConnection.js";
import { AGENCY } from "../config/agency.js";
import { HttpError } from "../errors/HttpError.js";
import type { ContractData } from "../models/trade.model.js";
import { localDateTime, logEvent } from "../utils/logger.js";
import { num, sqlDate, withTransaction } from "../utils/transaction.js";
import { lockTrade } from "./trade.service.js";

/** Private folder, outside express.static. */
const STORAGE_FOLDER = resolve(process.env["STORAGE_FOLDER"] ?? "storage");
const CONTRACT_TIMEOUT_MS = 5000;

const TRADE_TYPE_TEXT = {
  Purchase: "Sale of a car from the dealership to the customer",
  Sale: "Purchase of the customer's car by the dealership",
} as const;

/** "$255,000.00 MXN" */
export function formatMoney(amount: number): string {
  return `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)} MXN`;
}

/**
 * D4: the next contract ("CT-2026-0007") or receipt ("RC-2026-0007") number, taken INSIDE the
 * caller's transaction: the counter row stays locked until it ends, and a rollback gives it back.
 */
export async function nextNumber(conn: PoolConnection, counter: "contract" | "receipt"): Promise<string> {
  const year = Number(localDateTime().slice(0, 4)); // the dealership's year, not the server's
  await conn.execute(
    `INSERT INTO document_counters (counter_name, counter_year, last_number) VALUES (?, ?, 0)
     ON DUPLICATE KEY UPDATE last_number = last_number`,
    [counter, year],
  );
  await conn.execute(
    "UPDATE document_counters SET last_number = LAST_INSERT_ID(last_number + 1) WHERE counter_name = ? AND counter_year = ?",
    [counter, year],
  );
  // LAST_INSERT_ID() belongs to this connection, so another transaction cannot change it.
  const [rows] = await conn.query<RowDataPacket[]>("SELECT LAST_INSERT_ID() AS value");
  return `${counter === "contract" ? "CT" : "RC"}-${year}-${String(rows[0]?.["value"]).padStart(4, "0")}`;
}

export async function findContract(db: Pool | PoolConnection, tradeId: number) {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT contract_number, ${sqlDate("generated_at", "generated_at")}, pdf_path FROM contracts WHERE trade_id = ?`,
    [tradeId],
  );
  const row = rows[0];
  return row ? { contractNumber: String(row["contract_number"]), generatedAt: String(row["generated_at"]), pdfPath: (row["pdf_path"] ?? null) as string | null } : null;
}

async function contractData(conn: PoolConnection, tradeId: number): Promise<ContractData> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT t.trade_id, t.trade_type, t.price, t.payment_method, t.payment_reference,
            ${sqlDate("COALESCE(t.registered_at, NOW())", "contract_date")},
            s.name AS employee_name, a.client_name, a.client_phone, a.client_email,
            c.vin, c.plates, c.brand, c.model, c.year, c.mileage, c.color
       FROM trades t
       JOIN appointments a ON a.appointment_id = t.appointment_id
       JOIN staff s ON s.staff_id = t.employee_id
       LEFT JOIN cars c ON c.car_id = t.car_id
      WHERE t.trade_id = ?`,
    [tradeId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "Trade not found");
  const data: ContractData = {
    tradeId: Number(row["trade_id"]),
    tradeType: row["trade_type"],
    price: num(row["price"]),
    paymentMethod: row["payment_method"] ?? null,
    paymentReference: row["payment_reference"] ?? null,
    date: row["contract_date"] ?? null,
    employeeName: row["employee_name"],
    client: { name: row["client_name"] ?? null, phone: row["client_phone"] ?? null, email: row["client_email"] ?? null },
    car: {
      vin: row["vin"] ?? null,
      plates: row["plates"] ?? null,
      brand: row["brand"] ?? null,
      model: row["model"] ?? null,
      year: num(row["year"]),
      mileage: num(row["mileage"]),
      color: row["color"] ?? null,
    },
  };
  // U6.4: every field a contract cannot go without.
  const required: [string, unknown][] = [
    ["clientName", data.client.name], ["vin", data.car.vin], ["brand", data.car.brand], ["model", data.car.model],
    ["year", data.car.year], ["mileage", data.car.mileage], ["tradeType", data.tradeType], ["price", data.price],
    ["paymentMethod", data.paymentMethod], ["date", data.date],
  ];
  const missing = required.filter(([, value]) => value === null || value === undefined || value === "").map(([field]) => field);
  if (missing.length > 0) throw new HttpError(422, "The contract data is incomplete.", { missing });
  return data;
}

/** Writes the contract PDF to `filePath` with pdfkit. */
function renderContractPdf(data: ContractData, contractNumber: string, filePath: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const doc = new PDFDocument({
      size: "LETTER",
      margin: 56,
      // The number and the VIN also go in the metadata, so the file can be found by them.
      info: { Title: `Contract ${contractNumber}`, Subject: `VIN ${data.car.vin ?? ""}`, Author: AGENCY.name },
    });
    const out = createWriteStream(filePath);
    out.on("finish", () => resolvePromise());
    out.on("error", reject);
    doc.on("error", reject);
    doc.pipe(out);

    const { client, car } = data;
    doc.fontSize(18).text(AGENCY.name, { align: "center" });
    doc.fontSize(9).text(`${AGENCY.address} · ${AGENCY.phone}`, { align: "center" }).moveDown();
    doc.fontSize(14).text("Purchase and sale contract", { align: "center" });
    doc.fontSize(11).text(`Contract number: ${contractNumber}`, { align: "center" });
    doc.text(`Date: ${data.date}`, { align: "center" }).moveDown();

    doc.fontSize(12).text("1. Parties");
    doc.fontSize(10)
      .text(`Dealership: ${AGENCY.name}, represented by ${data.employeeName}.`)
      .text(`Customer: ${client.name}. Phone: ${client.phone ?? "-"}. Email: ${client.email ?? "-"}.`)
      .moveDown();

    doc.fontSize(12).text("2. Vehicle");
    doc.fontSize(10)
      .text(`${car.brand} ${car.model} ${car.year}, color ${car.color ?? "-"}.`)
      .text(`VIN: ${car.vin}. Plates: ${car.plates ?? "none"}. Mileage: ${new Intl.NumberFormat("en-US").format(car.mileage ?? 0)} km.`)
      .moveDown();

    doc.fontSize(12).text("3. Operation");
    doc.fontSize(10)
      .text(`Type: ${TRADE_TYPE_TEXT[data.tradeType]}.`)
      .text(`Price: ${formatMoney(data.price ?? 0)}.`)
      .text(`Payment method: ${data.paymentMethod}. Payment reference: ${data.paymentReference ?? "-"}.`)
      .moveDown();

    doc.fontSize(12).text("4. Clauses");
    doc.fontSize(10)
      .text("a) The seller delivers the vehicle described above, free of liens, with the documents that prove its ownership.")
      .text("b) The buyer pays the price above using the payment method stated in this contract.")
      .text("c) The operation is final once a manager of the dealership approves it and the receipt is issued.")
      .moveDown(3);

    const y = doc.y;
    doc.text("______________________________", 56, y).text("Customer", 56, y + 14);
    doc.text("______________________________", 330, y).text(`For ${AGENCY.name}`, 330, y + 14);
    doc.end();
  });
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

const exists = (path: string) => access(path).then(() => true, () => false);

/**
 * A generated contract whose PDF is already in place, while its transaction is still open.
 * After COMMIT call keep(); after a rollback call discard(), which deletes the new file
 * (and puts back the previous PDF when it was a regeneration).
 */
export interface StagedContract {
  contractNumber: string;
  keep(): Promise<void>;
  discard(): Promise<void>;
}

/**
 * US-18, inside the caller's transaction (D6): validates the data, keeps or takes the number,
 * writes the PDF (5 s at most) and saves the contracts row. Throws 422 or 503; the caller rolls back.
 */
export async function generateContract(conn: PoolConnection, tradeId: number, staffId: number): Promise<StagedContract> {
  const data = await contractData(conn, tradeId);
  // No FOR UPDATE here: the caller already locked the trade row, which protects its contract.
  const existing = await findContract(conn, tradeId);
  const contractNumber = existing?.contractNumber ?? (await nextNumber(conn, "contract"));

  const folder = join(STORAGE_FOLDER, "contracts");
  await mkdir(folder, { recursive: true });
  const temp = join(folder, `.${contractNumber}.${randomUUID()}.tmp`);
  const target = join(folder, `${contractNumber}.pdf`);
  try {
    await withTimeout(renderContractPdf(data, contractNumber, temp), CONTRACT_TIMEOUT_MS);
  } catch (error) {
    // A late pdfkit may still finish writing: delete the temporary file in any case.
    setTimeout(() => void rm(temp, { force: true }), CONTRACT_TIMEOUT_MS).unref();
    await rm(temp, { force: true });
    logEvent("contract.failed", { staffId, tradeId, contractNumber, error: String(error) });
    throw new HttpError(503, "The contract could not be generated, try again.");
  }

  // A regeneration replaces the PDF: the previous one is kept aside until the COMMIT.
  const backup = (await exists(target)) ? `${target}.${randomUUID()}.bak` : null;
  const discard = async () => {
    await rm(temp, { force: true });
    await rm(target, { force: true });
    if (backup && (await exists(backup))) await rename(backup, target);
  };
  const pdfPath = `contracts/${contractNumber}.pdf`;
  try {
    if (backup) await rename(target, backup);
    await rename(temp, target);
    // D5: one contract per trade. Regenerating keeps the number and replaces the PDF and generated_at.
    if (existing === null) {
      await conn.execute("INSERT INTO contracts (contract_number, trade_id, generated_at, pdf_path) VALUES (?, ?, NOW(), ?)", [contractNumber, tradeId, pdfPath]);
    } else {
      await conn.execute("UPDATE contracts SET generated_at = NOW(), pdf_path = ? WHERE trade_id = ?", [pdfPath, tradeId]);
    }
  } catch (error) {
    await discard();
    throw error;
  }

  return {
    contractNumber,
    keep: async () => {
      if (backup) await rm(backup, { force: true });
      logEvent("contract.generated", { staffId, tradeId, contractNumber });
    },
    discard,
  };
}

/** POST /trades/:id/contract: retry or reprint, same number (D5). */
export async function regenerateContract(tradeId: number, staffId: number): Promise<{ contractNumber: string; generatedAt: string }> {
  let staged: StagedContract | undefined;
  try {
    await withTransaction(async (conn) => {
      const trade = await lockTrade(conn, tradeId);
      if (trade.status !== "In progress" && trade.status !== "Pending approval") {
        throw new HttpError(409, `The contract of a trade with status ${trade.status} cannot be generated again.`);
      }
      if (!(await findContract(conn, tradeId))) throw new HttpError(409, "This trade has no contract yet: register it first.");
      staged = await generateContract(conn, tradeId, staffId);
    });
  } catch (error) {
    await staged?.discard();
    throw error;
  }
  await staged?.keep();
  const saved = await findContract(pool, tradeId);
  if (!saved) throw new HttpError(404, "Contract not found");
  return { contractNumber: saved.contractNumber, generatedAt: saved.generatedAt };
}

/** The absolute path of a saved PDF, or null if it is missing or outside the storage folder. */
export async function contractFile(pdfPath: string | null): Promise<string | null> {
  if (!pdfPath) return null;
  const file = resolve(STORAGE_FOLDER, pdfPath);
  // Defense in depth: never serve anything outside the storage folder.
  const inside = relative(STORAGE_FOLDER, file);
  if (inside === "" || inside.startsWith("..")) return null;
  return (await exists(file)) ? file : null;
}

/** GET /trades/:id/contract. The path always comes from the database, never from the request. */
export async function getContractPdf(tradeId: number) {
  const contract = await findContract(pool, tradeId);
  if (!contract) throw new HttpError(404, "Contract not found");
  const file = await contractFile(contract.pdfPath);
  if (!file) throw new HttpError(404, "Contract file not found");
  return { stream: createReadStream(file), fileName: `${contract.contractNumber}.pdf` };
}
