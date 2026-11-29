import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, type ReadStream } from "node:fs";
import { access, mkdir, rename, rm } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import type { Pool, PoolConnection } from "mysql2/promise";
import PDFDocument from "pdfkit";
import { AGENCY } from "../config/agency.js";
import { ConflictError, IncompleteDataError, NotFoundError, ServiceUnavailableError } from "../errors/HttpError.js";
import type { ContractData, TradeClosingRepository } from "../repositories/tradeClosing.repository.js";
import { logEvent } from "../utils/logger.js";
import { withTransaction } from "../utils/transaction.js";
import { localYear, nextNumber } from "./counter.service.js";

/** Private folder, outside express.static. STORAGE_FOLDER lets the tests use a temporary one. */
export const STORAGE_FOLDER = resolve(process.env["STORAGE_FOLDER"] ?? "storage");
export const CONTRACT_TIMEOUT_MS = 5000;
export const CONTRACT_FAILED = "The contract could not be generated, try again.";

const TRADE_TYPE_TEXT = {
  Purchase: "Sale of a car from the dealership to the customer",
  Sale: "Purchase of the customer's car by the dealership",
} as const;

/** "$255,000.00 MXN" */
export function formatMoney(amount: number): string {
  return `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)} MXN`;
}

/** U6.4: every field a contract cannot go without. Returns the ones that are missing. */
export function missingContractFields(data: ContractData): string[] {
  const required: [string, unknown][] = [
    ["clientName", data.client.name],
    ["vin", data.car.vin],
    ["brand", data.car.brand],
    ["model", data.car.model],
    ["year", data.car.year],
    ["mileage", data.car.mileage],
    ["tradeType", data.tradeType],
    ["price", data.price],
    ["paymentMethod", data.paymentMethod],
    ["date", data.date],
  ];
  return required.filter(([, value]) => value === null || value === undefined || (typeof value === "string" && value.trim() === "")).map(([field]) => field);
}

export function assertContractData(data: ContractData): void {
  const missing = missingContractFields(data);
  if (missing.length > 0) throw new IncompleteDataError("The contract data is incomplete.", missing);
}

/** Writes the contract PDF to `filePath` with pdfkit. */
export function renderContractPdf(data: ContractData, contractNumber: string, filePath: string): Promise<void> {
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

/** Lets the tests force a pdfkit failure (T6.5) without touching the rest of the service. */
export const contractPdf = { render: renderContractPdf };

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * A generated contract whose PDF is already in place, while its transaction is still open.
 * After COMMIT call keep(); after a rollback call discard(), which deletes the new file
 * (and puts back the previous PDF when it was a regeneration).
 */
export interface StagedContract {
  contractNumber: string;
  pdfPath: string;
  keep(): Promise<void>;
  discard(): Promise<void>;
}

export class ContractService {
  constructor(
    private readonly pool: Pool,
    private readonly repository: TradeClosingRepository,
    private readonly storageFolder = STORAGE_FOLDER,
  ) {}

  /**
   * US-18, inside the caller's transaction (D6): validates the data, keeps or takes the number,
   * writes the PDF (5 s at most) and saves the contracts row. Throws 422 or 503; the caller rolls back.
   */
  async generate(conn: PoolConnection, tradeId: number, staffId: number): Promise<StagedContract> {
    const data = await this.repository.contractData(conn, tradeId);
    if (!data) throw new NotFoundError("Trade not found");
    assertContractData(data);

    // No FOR UPDATE here: the caller already locked the trade row, which protects its contract.
    // Locking a contract row that does not exist yet would take a gap lock, and two
    // registrations at once would then deadlock on their INSERTs.
    const existing = await this.repository.findContract(conn, tradeId);
    const contractNumber = existing?.contractNumber ?? (await nextNumber(conn, "contract", localYear()));

    const folder = join(this.storageFolder, "contracts");
    await mkdir(folder, { recursive: true });
    const temp = join(folder, `.${contractNumber}.${randomUUID()}.tmp`);
    const target = join(folder, `${contractNumber}.pdf`);
    try {
      await withTimeout(contractPdf.render(data, contractNumber, temp), CONTRACT_TIMEOUT_MS);
    } catch (error) {
      // A late pdfkit may still finish writing: delete the temporary file in any case.
      setTimeout(() => void rm(temp, { force: true }), CONTRACT_TIMEOUT_MS).unref();
      await rm(temp, { force: true });
      logEvent("contract.failed", { staffId, tradeId, contractNumber, error: String(error) });
      throw new ServiceUnavailableError(CONTRACT_FAILED);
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
      await this.repository.saveContract(conn, tradeId, contractNumber, pdfPath, existing === null);
    } catch (error) {
      await discard();
      throw error;
    }

    return {
      contractNumber,
      pdfPath,
      keep: async () => {
        if (backup) await rm(backup, { force: true });
        logEvent("contract.generated", { staffId, tradeId, contractNumber });
      },
      discard,
    };
  }

  /** POST /trades/:id/contract: retry or reprint, same number (D5). */
  async regenerate(tradeId: number, staffId: number): Promise<{ contractNumber: string; generatedAt: string }> {
    let staged: StagedContract | null = null;
    try {
      await withTransaction(this.pool, async (conn) => {
        const trade = await this.repository.lockTrade(conn, tradeId);
        if (!trade) throw new NotFoundError("Trade not found");
        if (trade.status !== "In progress" && trade.status !== "Pending approval") {
          throw new ConflictError(`The contract of a trade with status ${trade.status} cannot be generated again.`);
        }
        if (!(await this.repository.findContract(conn, tradeId))) {
          throw new ConflictError("This trade has no contract yet: register it first.");
        }
        staged = await this.generate(conn, tradeId, staffId);
      });
    } catch (error) {
      await (staged as StagedContract | null)?.discard();
      throw error;
    }
    await (staged as StagedContract | null)?.keep();
    const saved = await this.repository.findContract(this.pool, tradeId);
    if (!saved) throw new NotFoundError("Contract not found");
    return { contractNumber: saved.contractNumber, generatedAt: saved.generatedAt };
  }

  /** The absolute path of a saved PDF, or null if it is missing or outside the storage folder. */
  private async pdfFile(pdfPath: string | null): Promise<string | null> {
    if (!pdfPath) return null;
    const file = resolve(this.storageFolder, pdfPath);
    // Defense in depth: never serve anything outside the storage folder.
    const inside = relative(this.storageFolder, file);
    if (inside === "" || inside.startsWith("..") || inside.includes(`..${sep}`)) return null;
    return (await exists(file)) ? file : null;
  }

  async hasPdf(pdfPath: string | null): Promise<boolean> {
    return (await this.pdfFile(pdfPath)) !== null;
  }

  /** GET /trades/:id/contract. The path always comes from the database, never from the request. */
  async getPdf(tradeId: number): Promise<{ stream: ReadStream; fileName: string }> {
    const contract = await this.repository.findContract(this.pool, tradeId);
    if (!contract) throw new NotFoundError("Contract not found");
    const file = await this.pdfFile(contract.pdfPath);
    if (!file) throw new NotFoundError("Contract file not found");
    return { stream: createReadStream(file), fileName: `${contract.contractNumber}.pdf` };
  }
}
