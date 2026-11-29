import type { Pool, PoolConnection } from "mysql2/promise";
import { assertTransition } from "../domain/tradeStateMachine.js";
import { BadRequestError, ConflictError, MissingRequirementsError, NotFoundError } from "../errors/HttpError.js";
import type { MySqlTradeRepository, TradeDetails } from "../repositories/trade.repository.js";
import type {
  Inspection,
  LockedTrade,
  NewInspection,
  RequirementCheck,
  TradeClosingRepository,
  TradeListItem,
} from "../repositories/tradeClosing.repository.js";
import type { DocumentType } from "../repositories/trade.repository.js";
import { logEvent } from "../utils/logger.js";
import { withTransaction } from "../utils/transaction.js";
import type { RegisterInput } from "../validators/tradeClosing.js";
import type { ContractService, StagedContract } from "./contract.service.js";
import { formatMoney } from "./contract.service.js";
import { localYear, nextNumber } from "./counter.service.js";
import { enqueueMail } from "./mailer.js";
import type { PriceBreakdown } from "./pricing.engine.js";
import { savedBreakdown } from "./trade.service.js";

/** Everything the staff sees of a trade before registering or deciding it (7.1). */
export interface TradeReview extends TradeDetails {
  priceBreakdown: PriceBreakdown | null;
  calculatedPrice: number | null;
  requirements: RequirementCheck[];
  missing: string[];
  latestInspection: Inspection | null;
  contract: { contractNumber: string; generatedAt: string; hasPdf: boolean; url: string } | null;
  receipt: { receiptNumber: string; issueDate: string; amount: number } | null;
}

/** "REF-889911234" -> "****1234": a payment reference never goes complete in an email. */
export function maskReference(reference: string | null): string {
  if (!reference) return "-";
  return `****${reference.slice(-4)}`;
}

const toCents = (amount: number) => Math.round(amount * 100);
const contractUrl = (tradeId: number) => `/api/v1/trades/${tradeId}/contract`;

type Trades = Pick<MySqlTradeRepository, "findTradeDetails">;

/**
 * Flow 6: register (US-17), contract (US-18), approve / reject / return (US-19) and cancel.
 * Every change locks the trade (FOR UPDATE), asks the state machine and updates with a
 * condition on the current status (D11); emails and logs go after the COMMIT.
 */
export class TradeClosingService {
  constructor(
    private readonly pool: Pool,
    private readonly repository: TradeClosingRepository,
    private readonly trades: Trades,
    private readonly contracts: ContractService,
  ) {}

  // -------------------------------------------------------------- reads

  async list(filter: { status: string | null; assignedToMe: boolean }, staffId: number): Promise<{ trades: TradeListItem[] }> {
    return { trades: await this.repository.list({ status: filter.status, employeeId: filter.assignedToMe ? staffId : null }) };
  }

  async getReview(tradeId: number): Promise<TradeReview> {
    const details = await this.trades.findTradeDetails(tradeId);
    if (!details) throw new NotFoundError("Trade not found");
    const [{ checks, calculatedPrice }, latestInspection, contract, receipt] = await Promise.all([
      this.repository.requirements(this.pool, { tradeId, carId: details.car.carId, tradeDate: details.tradeDate }),
      this.repository.latestInspection(this.pool, details.car.carId),
      this.repository.findContract(this.pool, tradeId),
      this.repository.findReceipt(this.pool, tradeId),
    ]);
    return {
      ...details,
      priceBreakdown: savedBreakdown(details),
      calculatedPrice,
      requirements: checks,
      missing: checks.filter((c) => !c.met).map((c) => c.requirement),
      latestInspection,
      contract: contract
        ? {
            contractNumber: contract.contractNumber,
            generatedAt: contract.generatedAt,
            hasPdf: await this.contracts.hasPdf(contract.pdfPath),
            url: contractUrl(tradeId),
          }
        : null,
      receipt,
    };
  }

  // ---------------------------------------------------------- US-17 + US-18

  async register(tradeId: number, staffId: number, input: RegisterInput): Promise<{ trade: TradeReview; contractNumber: string; contractUrl: string }> {
    const stage: { contract?: StagedContract } = {};
    let outcome: { priceOverride: boolean; calculatedPrice: number | null };
    try {
      outcome = await withTransaction(this.pool, async (conn) => {
        const trade = await this.lock(conn, tradeId);
        assertTransition("trade", trade.status, "Pending approval");

        // D2: the full list of what is missing, not only the first thing.
        const { checks, calculatedPrice } = await this.repository.requirements(conn, trade);
        const missing = checks.filter((c) => !c.met).map((c) => c.requirement);
        if (missing.length > 0) throw new MissingRequirementsError("The trade cannot be registered yet.", missing);

        // D3: a price different from the calculated one is flagged for the manager.
        const priceOverride = calculatedPrice !== null && toCents(calculatedPrice) !== toCents(input.price);
        await this.repository.updateTradeStatus(
          conn,
          tradeId,
          "In progress",
          "Pending approval",
          { price: input.price, payment_method: input.paymentMethod, payment_reference: input.paymentReference, price_override: priceOverride },
          ["registered_at = NOW()", "manager_comments = NULL"],
        );
        // D6: the contract is part of the same transaction; if it fails, nothing changes.
        stage.contract = await this.contracts.generate(conn, tradeId, staffId);
        return { priceOverride, calculatedPrice };
      });
    } catch (error) {
      await stage.contract?.discard();
      throw error;
    }
    const contract = stage.contract as StagedContract;
    await contract.keep();

    const trade = await this.getReview(tradeId);
    const overrideText = outcome.priceOverride
      ? `\nNegotiated price: ${formatMoney(input.price)} (calculated: ${formatMoney(outcome.calculatedPrice ?? 0)}).`
      : "";
    for (const manager of await this.repository.managers()) {
      enqueueMail({
        to: manager.email,
        subject: `New trade pending approval: ${trade.tradeType} ${tradeId}${outcome.priceOverride ? " (negotiated price)" : ""}`,
        text: `Hello ${manager.name},\n\n${trade.employeeName} registered trade ${tradeId} (${trade.car.brand} ${trade.car.model} ${trade.car.year}) for ${formatMoney(input.price)}, paid by ${input.paymentMethod} (reference ${maskReference(input.paymentReference)}).\nContract: ${contract.contractNumber}.${overrideText}\n\nCarWeb`,
      });
    }
    logEvent("trade.registered", {
      employeeId: staffId,
      tradeId,
      price: input.price,
      paymentMethod: input.paymentMethod,
      ...(outcome.priceOverride ? { calculatedPrice: outcome.calculatedPrice, agreedPrice: input.price } : {}),
    });
    return { trade, contractNumber: contract.contractNumber, contractUrl: contractUrl(tradeId) };
  }

  // ------------------------------------------------------------------ US-19

  async approve(tradeId: number, managerId: number, body: { salePrice: number | null }): Promise<{ trade: TradeReview; receiptNumber: string; amount: number; issueDate: string }> {
    const { receiptNumber, amount } = await withTransaction(this.pool, async (conn) => {
      const trade = await this.lock(conn, tradeId);
      assertTransition("trade", trade.status, "Completed");

      const missing: string[] = [];
      if (trade.price === null) missing.push("price");
      if (trade.paymentMethod === null) missing.push("paymentMethod");
      if (trade.paymentReference === null) missing.push("paymentReference");
      if (!(await this.repository.findContract(conn, tradeId))) missing.push("contract");
      if (missing.length > 0 || trade.price === null) throw new MissingRequirementsError("The trade cannot be approved yet.", missing);
      const carId = this.carOf(trade);
      const carStatus = await this.repository.lockCarStatus(conn, carId);

      // D7: what happens to the car depends on who buys.
      let carTo: string;
      let carFields: Record<string, unknown>;
      let movement: ["In" | "Out", "Purchase" | "Sale"];
      if (trade.tradeType === "Purchase") {
        carTo = "Sold";
        carFields = { inventory_status: "Out of stock" };
        movement = ["Out", "Sale"];
      } else {
        const inspection = await this.repository.latestInspection(conn, carId);
        carTo = inspection?.result === "Spare parts only" ? "Spare parts" : "Available";
        if (carTo === "Available" && body.salePrice === null) {
          throw new BadRequestError("salePrice is required to put the customer's car on sale");
        }
        carFields = { inventory_status: "In stock", purchase_price: trade.price };
        if (carTo === "Available") carFields = { ...carFields, sale_price: body.salePrice, base_price: body.salePrice };
        movement = ["In", "Purchase"];
      }
      assertTransition("car", carStatus ?? "unknown", carTo);

      await this.repository.updateTradeStatus(conn, tradeId, "Pending approval", "Completed", { is_active: false, manager_id: managerId }, ["decided_at = NOW()"]);
      await this.repository.updateCarStatus(conn, carId, carStatus as string, carTo, carFields);
      await this.repository.insertCarMovement(conn, carId, managerId, movement[0], movement[1]);
      const number = await nextNumber(conn, "receipt", localYear());
      await this.repository.insertReceipt(conn, number, tradeId, trade.price);
      return { receiptNumber: number, amount: trade.price };
    });

    const trade = await this.getReview(tradeId);
    const carName = `${trade.car.brand} ${trade.car.model} ${trade.car.year}`;
    enqueueMail({
      to: trade.employeeEmail,
      subject: `Trade ${tradeId} approved`,
      text: `Hello ${trade.employeeName},\n\nTrade ${tradeId} (${carName}) was approved. Receipt ${receiptNumber} for ${formatMoney(amount)}.\n\nCarWeb`,
    });
    enqueueMail({
      to: trade.appointment.clientEmail,
      subject: `Your operation for the ${carName} was completed`,
      text: `Hello ${trade.appointment.clientName},\n\nYour operation was completed. Receipt ${receiptNumber} for ${formatMoney(amount)}.\n\nThank you,\nCarWeb`,
    });
    logEvent("trade.approved", { managerId, tradeId, decision: "approved", receiptNumber, amount });
    return { trade, receiptNumber, amount, issueDate: trade.receipt?.issueDate ?? "" };
  }

  async reject(tradeId: number, managerId: number, reason: string): Promise<{ trade: TradeReview }> {
    await withTransaction(this.pool, async (conn) => {
      const trade = await this.lock(conn, tradeId);
      assertTransition("trade", trade.status, "Rejected");
      await this.restoreCar(conn, trade);
      await this.repository.updateTradeStatus(conn, tradeId, "Pending approval", "Rejected", { rejection_reason: reason, is_active: false, manager_id: managerId }, ["decided_at = NOW()"]);
    });

    const trade = await this.getReview(tradeId);
    const carName = `${trade.car.brand} ${trade.car.model} ${trade.car.year}`;
    enqueueMail({
      to: trade.employeeEmail,
      subject: `Trade ${tradeId} rejected`,
      text: `Hello ${trade.employeeName},\n\nTrade ${tradeId} (${carName}) was rejected.\nReason: ${reason}\n\nCarWeb`,
    });
    enqueueMail({
      to: trade.appointment.clientEmail,
      subject: `Your operation for the ${carName} was not approved`,
      text: `Hello ${trade.appointment.clientName},\n\nWe are sorry: your operation was not approved.\nReason: ${reason}\n\nCarWeb`,
    });
    logEvent("trade.rejected", { managerId, tradeId, decision: "rejected", reason });
    return { trade };
  }

  /** D9: back to the employee with comments; registering again keeps the contract number. */
  async returnToEmployee(tradeId: number, managerId: number, comments: string): Promise<{ trade: TradeReview }> {
    await withTransaction(this.pool, async (conn) => {
      const trade = await this.lock(conn, tradeId);
      assertTransition("trade", trade.status, "In progress");
      await this.repository.updateTradeStatus(conn, tradeId, "Pending approval", "In progress", { manager_comments: comments });
    });

    const trade = await this.getReview(tradeId);
    enqueueMail({
      to: trade.employeeEmail,
      subject: `Trade ${tradeId} returned for changes`,
      text: `Hello ${trade.employeeName},\n\nThe manager returned trade ${tradeId} (${trade.car.brand} ${trade.car.model} ${trade.car.year}).\nComments: ${comments}\n\nCarWeb`,
    });
    logEvent("trade.returned", { managerId, tradeId, decision: "returned", comments });
    return { trade };
  }

  /** D10: the staff cancels a trade in progress; the appointment is not touched. */
  async cancelByStaff(tradeId: number, staffId: number, reason: string): Promise<{ trade: TradeReview }> {
    await withTransaction(this.pool, async (conn) => {
      const trade = await this.lock(conn, tradeId);
      assertTransition("trade", trade.status, "Cancelled");
      await this.restoreCar(conn, trade);
      await this.repository.updateTradeStatus(conn, tradeId, "In progress", "Cancelled", { cancel_reason: reason, is_active: false });
    });

    const trade = await this.getReview(tradeId);
    const carName = `${trade.car.brand} ${trade.car.model} ${trade.car.year}`;
    enqueueMail({
      to: trade.appointment.clientEmail,
      subject: `Your operation for the ${carName} was cancelled`,
      text: `Hello ${trade.appointment.clientName},\n\nWe cancelled your operation ${tradeId}.\nReason: ${reason}\n\nCarWeb`,
    });
    logEvent("trade.cancelled_by_staff", { staffId, tradeId, reason });
    return { trade };
  }

  // ----------------------------------------------- minimal flow 5 (D2 inputs)

  async recordInspection(tradeId: number, staffId: number, input: NewInspection): Promise<{ trade: TradeReview; inspectionId: number }> {
    const { inspectionId, carId } = await withTransaction(this.pool, async (conn) => {
      const trade = await this.lockInProgress(conn, tradeId, "inspected");
      const carId = this.carOf(trade);
      return { inspectionId: await this.repository.insertInspection(conn, carId, input), carId };
    });
    logEvent("inspection.recorded", { staffId, tradeId, carId, inspectionId, result: input.result });
    return { trade: await this.getReview(tradeId), inspectionId };
  }

  async setDocumentStatus(tradeId: number, staffId: number, documentType: DocumentType, status: "Pending" | "Received" | "Rejected"): Promise<{ trade: TradeReview }> {
    await withTransaction(this.pool, async (conn) => {
      await this.lockInProgress(conn, tradeId, "reviewed");
      if (!(await this.repository.setDocumentStatus(conn, tradeId, documentType, status))) {
        throw new NotFoundError("This trade does not require that document");
      }
    });
    logEvent("document.reviewed", { staffId, tradeId, documentType, status });
    return { trade: await this.getReview(tradeId) };
  }

  async completeAppointment(tradeId: number, staffId: number): Promise<{ trade: TradeReview }> {
    const appointmentId = await withTransaction(this.pool, async (conn) => {
      const trade = await this.lockInProgress(conn, tradeId, "attended");
      if (!(await this.repository.completeAppointment(conn, trade.appointmentId, staffId))) {
        throw new ConflictError("The appointment of this trade is not pending or confirmed.");
      }
      return trade.appointmentId;
    });
    logEvent("appointment.completed", { staffId, tradeId, appointmentId });
    return { trade: await this.getReview(tradeId) };
  }

  // ------------------------------------------------------------- helpers

  private async lock(conn: PoolConnection, tradeId: number): Promise<LockedTrade> {
    const trade = await this.repository.lockTrade(conn, tradeId);
    if (!trade) throw new NotFoundError("Trade not found");
    return trade;
  }

  private async lockInProgress(conn: PoolConnection, tradeId: number, action: string): Promise<LockedTrade> {
    const trade = await this.lock(conn, tradeId);
    if (trade.status !== "In progress") throw new ConflictError(`A trade with status ${trade.status} cannot be ${action}.`);
    return trade;
  }

  private carOf(trade: LockedTrade): number {
    if (trade.carId === null) throw new ConflictError("This trade is for a spare part; it is closed in flow 7.");
    return trade.carId;
  }

  /**
   * D8 and D10: a rejected or cancelled purchase gives the car back to the catalog;
   * the customer's car of a sale never enters the stock.
   */
  private async restoreCar(conn: PoolConnection, trade: LockedTrade): Promise<void> {
    const carId = this.carOf(trade);
    const status = await this.repository.lockCarStatus(conn, carId);
    if (trade.tradeType === "Purchase") {
      assertTransition("car", status ?? "unknown", "Available");
      await this.repository.updateCarStatus(conn, carId, status as string, "Available");
    } else {
      await this.repository.markOutOfStock(conn, carId);
    }
  }
}
