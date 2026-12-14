import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { HttpError } from "../errors/HttpError.js";
import type { DocumentStatus, DocumentType, Inspection, LockedTrade, NewInspection, RegisterInput, RequirementCheck } from "../models/trade.model.js";
import { logEvent, sendMail } from "../utils/logger.js";
import { num, sqlDate, withTransaction } from "../utils/transaction.js";
import { contractFile, findContract, formatMoney, generateContract, nextNumber, type StagedContract } from "./contract.service.js";
import { findTradeDetails, lockTrade, managers, savedBreakdown } from "./trade.service.js";
import { assertTransition } from "./tradeStateMachine.js";

/**
 * Flow 6: register (US-17), contract (US-18), approve / reject / return (US-19) and cancel,
 * plus the minimal flow 5 they need (inspection, documents, attended appointment).
 * Every change locks the trade (FOR UPDATE), asks the state machine and updates with a
 * condition on the current status (D11); emails and logs go after the COMMIT.
 */

type Db = Pool | PoolConnection;

const STALE = "Another user already changed this trade; reload the page.";
const toCents = (amount: number) => Math.round(amount * 100);
const contractUrl = (tradeId: number) => `/api/v1/trades/${tradeId}/contract`;

/** "REF-889911234" -> "****1234": a payment reference never goes complete in an email. */
const maskReference = (reference: string) => `****${reference.slice(-4)}`;

// ------------------------------------------------------------------ SQL helpers

/**
 * D11: changes the status only if it is still `from`. Columns come from this file, never
 * from the request. 0 rows changed means someone else got there first: the caller rolls back.
 */
async function updateStatus(conn: PoolConnection, table: "trades" | "cars", id: number, from: string, to: string, fields: Record<string, unknown> = {}, rawSets: string[] = []) {
  const columns = Object.keys(fields);
  const sets = ["status = ?", ...columns.map((c) => `${c} = ?`), ...rawSets].join(", ");
  const key = table === "trades" ? "trade_id" : "car_id";
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE ${table} SET ${sets} WHERE ${key} = ? AND status = ?`,
    [to, ...columns.map((c) => (fields[c] ?? null) as string | number | boolean | null), id, from],
  );
  if (result.affectedRows !== 1) throw new HttpError(409, table === "trades" ? STALE : "Another user already changed this car; reload the page.");
}

async function lockCarStatus(conn: PoolConnection, carId: number): Promise<string> {
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT status FROM cars WHERE car_id = ? FOR UPDATE", [carId]);
  return rows[0] ? String(rows[0]["status"]) : "unknown";
}

/** The D2 checklist of a trade, and the calculated price of its breakdown. */
async function requirements(db: Db, trade: { tradeId: number; carId: number | null; tradeDate: string }) {
  const checks: RequirementCheck[] = [];
  const [inspections] = await db.execute<RowDataPacket[]>("SELECT inspection_id FROM inspections WHERE car_id = ? AND inspection_date >= ? LIMIT 1", [trade.carId, trade.tradeDate]);
  checks.push({ requirement: "inspection", met: inspections.length > 0 });

  const [documents] = await db.execute<RowDataPacket[]>("SELECT document_type, status FROM documents WHERE trade_id = ? ORDER BY document_id", [trade.tradeId]);
  for (const d of documents) checks.push({ requirement: `document:${d["document_type"]}`, met: d["status"] === "Received" });

  const [breakdowns] = await db.execute<RowDataPacket[]>("SELECT final_price FROM price_breakdowns WHERE trade_id = ?", [trade.tradeId]);
  checks.push({ requirement: "price_breakdown", met: breakdowns.length > 0 });

  const [cars] = await db.execute<RowDataPacket[]>("SELECT vin FROM cars WHERE car_id = ?", [trade.carId]);
  checks.push({ requirement: "vin", met: typeof cars[0]?.["vin"] === "string" && cars[0]["vin"].trim() !== "" });

  return { checks, missing: checks.filter((c) => !c.met).map((c) => c.requirement), calculatedPrice: num(breakdowns[0]?.["final_price"]) };
}

async function latestInspection(db: Db, carId: number | null): Promise<Inspection | null> {
  if (carId === null) return null;
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT inspection_id, ${sqlDate("inspection_date", "inspection_date")}, mechanical_condition, exterior_condition,
            interior_condition, faults, damage, observations, result
       FROM inspections WHERE car_id = ? ORDER BY inspection_date DESC, inspection_id DESC LIMIT 1`,
    [carId],
  );
  const row = rows[0];
  return row
    ? {
        inspectionId: Number(row["inspection_id"]),
        inspectionDate: row["inspection_date"],
        mechanicalCondition: row["mechanical_condition"],
        exteriorCondition: row["exterior_condition"],
        interiorCondition: row["interior_condition"],
        faults: row["faults"] ?? null,
        damage: row["damage"] ?? null,
        observations: row["observations"] ?? null,
        result: row["result"],
      }
    : null;
}

function carOf(trade: LockedTrade): number {
  if (trade.carId === null) throw new HttpError(409, "This trade is for a spare part; it is closed in flow 7.");
  return trade.carId;
}

async function lockInProgress(conn: PoolConnection, tradeId: number, action: string): Promise<LockedTrade> {
  const trade = await lockTrade(conn, tradeId);
  if (trade.status !== "In progress") throw new HttpError(409, `A trade with status ${trade.status} cannot be ${action}.`);
  return trade;
}

/**
 * D8 and D10: a rejected or cancelled purchase gives the car back to the catalog;
 * the customer's car of a sale never enters the stock.
 */
async function restoreCar(conn: PoolConnection, trade: LockedTrade): Promise<void> {
  const carId = carOf(trade);
  const status = await lockCarStatus(conn, carId);
  if (trade.tradeType === "Purchase") {
    assertTransition("car", status, "Available");
    await updateStatus(conn, "cars", carId, status, "Available");
  } else {
    await conn.execute("UPDATE cars SET inventory_status = 'Out of stock' WHERE car_id = ? AND status = 'Pending evaluation'", [carId]);
  }
}

// ------------------------------------------------------------------ reads

export async function listTrades(status: string | null, employeeId: number | null) {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (status !== null) {
    where.push("t.status = ?");
    params.push(status);
  }
  if (employeeId !== null) {
    where.push("t.employee_id = ?");
    params.push(employeeId);
  }
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT t.trade_id, t.trade_type, t.status, t.price, t.price_override, t.manager_comments, t.employee_id,
            ${sqlDate("t.trade_date", "trade_date")}, ${sqlDate("t.registered_at", "registered_at")},
            a.client_name, s.name AS employee_name, pb.final_price, c.car_id, c.brand, c.model, c.year
       FROM trades t
       JOIN appointments a ON a.appointment_id = t.appointment_id
       JOIN staff s ON s.staff_id = t.employee_id
       LEFT JOIN cars c ON c.car_id = t.car_id
       LEFT JOIN price_breakdowns pb ON pb.trade_id = t.trade_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY t.trade_date DESC, t.trade_id DESC
      LIMIT 200`,
    params,
  );
  return {
    trades: rows.map((r) => ({
      tradeId: Number(r["trade_id"]),
      tradeType: r["trade_type"],
      status: r["status"],
      tradeDate: r["trade_date"],
      registeredAt: r["registered_at"] ?? null,
      price: num(r["price"]),
      calculatedPrice: num(r["final_price"]),
      priceOverride: Boolean(r["price_override"]),
      hasManagerComments: typeof r["manager_comments"] === "string" && r["manager_comments"] !== "",
      clientName: r["client_name"],
      employeeId: Number(r["employee_id"]),
      employeeName: r["employee_name"],
      car: { carId: num(r["car_id"]), brand: r["brand"] ?? null, model: r["model"] ?? null, year: num(r["year"]) },
    })),
  };
}

/** Everything the staff sees of a trade before registering or deciding it (7.1). */
export async function getTradeReview(tradeId: number) {
  const details = await findTradeDetails(tradeId);
  if (!details) throw new HttpError(404, "Trade not found");
  const [{ checks, missing, calculatedPrice }, inspection, contract, receipts] = await Promise.all([
    requirements(pool, { tradeId, carId: details.car.carId, tradeDate: details.tradeDate }),
    latestInspection(pool, details.car.carId),
    findContract(pool, tradeId),
    pool.execute<RowDataPacket[]>(`SELECT receipt_number, ${sqlDate("issue_date", "issue_date")}, amount FROM receipts WHERE trade_id = ?`, [tradeId]),
  ]);
  const receipt = receipts[0][0];
  return {
    ...details,
    priceBreakdown: savedBreakdown(details),
    calculatedPrice,
    requirements: checks,
    missing,
    latestInspection: inspection,
    contract: contract
      ? {
          contractNumber: contract.contractNumber,
          generatedAt: contract.generatedAt,
          hasPdf: (await contractFile(contract.pdfPath)) !== null,
          url: contractUrl(tradeId),
        }
      : null,
    receipt: receipt ? { receiptNumber: String(receipt["receipt_number"]), issueDate: String(receipt["issue_date"]), amount: Number(receipt["amount"]) } : null,
  };
}

// ---------------------------------------------------------- US-17 + US-18

export async function registerTrade(tradeId: number, staffId: number, input: RegisterInput) {
  let contract: StagedContract | undefined;
  let outcome: { priceOverride: boolean; calculatedPrice: number | null };
  try {
    outcome = await withTransaction(async (conn) => {
      const trade = await lockTrade(conn, tradeId);
      assertTransition("trade", trade.status, "Pending approval");

      // D2: the full list of what is missing, not only the first thing.
      const { missing, calculatedPrice } = await requirements(conn, trade);
      if (missing.length > 0) throw new HttpError(409, "The trade cannot be registered yet.", { missing });

      // D3: a price different from the calculated one is flagged for the manager.
      const priceOverride = calculatedPrice !== null && toCents(calculatedPrice) !== toCents(input.price);
      await updateStatus(
        conn, "trades", tradeId, "In progress", "Pending approval",
        { price: input.price, payment_method: input.paymentMethod, payment_reference: input.paymentReference, price_override: priceOverride },
        ["registered_at = NOW()", "manager_comments = NULL"],
      );
      // D6: the contract is part of the same transaction; if it fails, nothing changes.
      contract = await generateContract(conn, tradeId, staffId);
      return { priceOverride, calculatedPrice };
    });
  } catch (error) {
    await contract?.discard();
    throw error;
  }
  const { contractNumber } = contract as StagedContract;
  await contract?.keep();

  const trade = await getTradeReview(tradeId);
  const overrideText = outcome.priceOverride
    ? `\nNegotiated price: ${formatMoney(input.price)} (calculated: ${formatMoney(outcome.calculatedPrice ?? 0)}).`
    : "";
  for (const manager of await managers()) {
    sendMail({
      to: manager.email,
      subject: `New trade pending approval: ${trade.tradeType} ${tradeId}${outcome.priceOverride ? " (negotiated price)" : ""}`,
      text: `Hello ${manager.name},\n\n${trade.employeeName} registered trade ${tradeId} (${trade.car.brand} ${trade.car.model} ${trade.car.year}) for ${formatMoney(input.price)}, paid by ${input.paymentMethod} (reference ${maskReference(input.paymentReference)}).\nContract: ${contractNumber}.${overrideText}\n\nCarWeb`,
    });
  }
  logEvent("trade.registered", {
    employeeId: staffId,
    tradeId,
    price: input.price,
    paymentMethod: input.paymentMethod,
    ...(outcome.priceOverride ? { calculatedPrice: outcome.calculatedPrice, agreedPrice: input.price } : {}),
  });
  return { trade, contractNumber, contractUrl: contractUrl(tradeId) };
}

// ------------------------------------------------------------------ US-19

export async function approveTrade(tradeId: number, managerId: number, salePrice: number | null) {
  const { receiptNumber, amount } = await withTransaction(async (conn) => {
    const trade = await lockTrade(conn, tradeId);
    assertTransition("trade", trade.status, "Completed");

    const missing: string[] = [];
    if (trade.price === null) missing.push("price");
    if (trade.paymentMethod === null) missing.push("paymentMethod");
    if (trade.paymentReference === null) missing.push("paymentReference");
    if (!(await findContract(conn, tradeId))) missing.push("contract");
    if (missing.length > 0 || trade.price === null) throw new HttpError(409, "The trade cannot be approved yet.", { missing });
    const carId = carOf(trade);
    const carStatus = await lockCarStatus(conn, carId);

    // D7: what happens to the car depends on who buys.
    let carTo = "Sold";
    let carFields: Record<string, unknown> = { inventory_status: "Out of stock" };
    let movement = ["Out", "Sale"];
    if (trade.tradeType === "Sale") {
      const inspection = await latestInspection(conn, carId);
      carTo = inspection?.result === "Spare parts only" ? "Spare parts" : "Available";
      if (carTo === "Available" && salePrice === null) throw new HttpError(400, "salePrice is required to put the customer's car on sale");
      carFields = { inventory_status: "In stock", purchase_price: trade.price };
      if (carTo === "Available") carFields = { ...carFields, sale_price: salePrice, base_price: salePrice };
      movement = ["In", "Purchase"];
    }
    assertTransition("car", carStatus, carTo);

    await updateStatus(conn, "trades", tradeId, "Pending approval", "Completed", { is_active: false, manager_id: managerId }, ["decided_at = NOW()"]);
    await updateStatus(conn, "cars", carId, carStatus, carTo, carFields);
    // stock_movements is append-only (two triggers); the composite key requires a Manager.
    await conn.execute(
      "INSERT INTO stock_movements (car_id, manager_id, manager_role, movement_type, reason) VALUES (?, ?, 'Manager', ?, ?)",
      [carId, managerId, ...movement],
    );
    const number = await nextNumber(conn, "receipt");
    await conn.execute("INSERT INTO receipts (receipt_number, trade_id, issue_date, amount) VALUES (?, ?, NOW(), ?)", [number, tradeId, trade.price]);
    return { receiptNumber: number, amount: trade.price };
  });

  const trade = await getTradeReview(tradeId);
  const carName = `${trade.car.brand} ${trade.car.model} ${trade.car.year}`;
  sendMail({
    to: trade.employeeEmail,
    subject: `Trade ${tradeId} approved`,
    text: `Hello ${trade.employeeName},\n\nTrade ${tradeId} (${carName}) was approved. Receipt ${receiptNumber} for ${formatMoney(amount)}.\n\nCarWeb`,
  });
  sendMail({
    to: trade.appointment.clientEmail,
    subject: `Your operation for the ${carName} was completed`,
    text: `Hello ${trade.appointment.clientName},\n\nYour operation was completed. Receipt ${receiptNumber} for ${formatMoney(amount)}.\n\nThank you,\nCarWeb`,
  });
  logEvent("trade.approved", { managerId, tradeId, decision: "approved", receiptNumber, amount });
  return { trade, receiptNumber, amount, issueDate: trade.receipt?.issueDate ?? "" };
}

export async function rejectTrade(tradeId: number, managerId: number, reason: string) {
  await withTransaction(async (conn) => {
    const trade = await lockTrade(conn, tradeId);
    assertTransition("trade", trade.status, "Rejected");
    await restoreCar(conn, trade);
    await updateStatus(conn, "trades", tradeId, "Pending approval", "Rejected", { rejection_reason: reason, is_active: false, manager_id: managerId }, ["decided_at = NOW()"]);
  });

  const trade = await getTradeReview(tradeId);
  const carName = `${trade.car.brand} ${trade.car.model} ${trade.car.year}`;
  sendMail({
    to: trade.employeeEmail,
    subject: `Trade ${tradeId} rejected`,
    text: `Hello ${trade.employeeName},\n\nTrade ${tradeId} (${carName}) was rejected.\nReason: ${reason}\n\nCarWeb`,
  });
  sendMail({
    to: trade.appointment.clientEmail,
    subject: `Your operation for the ${carName} was not approved`,
    text: `Hello ${trade.appointment.clientName},\n\nWe are sorry: your operation was not approved.\nReason: ${reason}\n\nCarWeb`,
  });
  logEvent("trade.rejected", { managerId, tradeId, decision: "rejected", reason });
  return { trade };
}

/** D9: back to the employee with comments; registering again keeps the contract number. */
export async function returnTrade(tradeId: number, managerId: number, comments: string) {
  await withTransaction(async (conn) => {
    const trade = await lockTrade(conn, tradeId);
    assertTransition("trade", trade.status, "In progress");
    await updateStatus(conn, "trades", tradeId, "Pending approval", "In progress", { manager_comments: comments });
  });

  const trade = await getTradeReview(tradeId);
  sendMail({
    to: trade.employeeEmail,
    subject: `Trade ${tradeId} returned for changes`,
    text: `Hello ${trade.employeeName},\n\nThe manager returned trade ${tradeId} (${trade.car.brand} ${trade.car.model} ${trade.car.year}).\nComments: ${comments}\n\nCarWeb`,
  });
  logEvent("trade.returned", { managerId, tradeId, decision: "returned", comments });
  return { trade };
}

/** D10: the staff cancels a trade in progress; the appointment is not touched. */
export async function cancelTrade(tradeId: number, staffId: number, reason: string) {
  await withTransaction(async (conn) => {
    const trade = await lockTrade(conn, tradeId);
    assertTransition("trade", trade.status, "Cancelled");
    await restoreCar(conn, trade);
    await updateStatus(conn, "trades", tradeId, "In progress", "Cancelled", { cancel_reason: reason, is_active: false });
  });

  const trade = await getTradeReview(tradeId);
  const carName = `${trade.car.brand} ${trade.car.model} ${trade.car.year}`;
  sendMail({
    to: trade.appointment.clientEmail,
    subject: `Your operation for the ${carName} was cancelled`,
    text: `Hello ${trade.appointment.clientName},\n\nWe cancelled your operation ${tradeId}.\nReason: ${reason}\n\nCarWeb`,
  });
  logEvent("trade.cancelled_by_staff", { staffId, tradeId, reason });
  return { trade };
}

// ----------------------------------------------- minimal flow 5 (D2 inputs)

export async function recordInspection(tradeId: number, staffId: number, i: NewInspection) {
  const { inspectionId, carId } = await withTransaction(async (conn) => {
    const carId = carOf(await lockInProgress(conn, tradeId, "inspected"));
    const [result] = await conn.execute<ResultSetHeader>(
      `INSERT INTO inspections (car_id, inspection_date, mechanical_condition, exterior_condition, interior_condition,
                                faults, damage, observations, result)
       VALUES (?, NOW(), ?, ?, ?, ?, ?, ?, ?)`,
      [carId, i.mechanicalCondition, i.exteriorCondition, i.interiorCondition, i.faults, i.damage, i.observations, i.result],
    );
    return { inspectionId: result.insertId, carId };
  });
  logEvent("inspection.recorded", { staffId, tradeId, carId, inspectionId, result: i.result });
  return { trade: await getTradeReview(tradeId), inspectionId };
}

export async function setDocumentStatus(tradeId: number, staffId: number, documentType: DocumentType, status: DocumentStatus) {
  await withTransaction(async (conn) => {
    await lockInProgress(conn, tradeId, "reviewed");
    const [result] = await conn.execute<ResultSetHeader>(
      "UPDATE documents SET status = ?, received_date = IF(? = 'Received', NOW(), NULL) WHERE trade_id = ? AND document_type = ?",
      [status, status, tradeId, documentType],
    );
    if (result.affectedRows !== 1) throw new HttpError(404, "This trade does not require that document");
  });
  logEvent("document.reviewed", { staffId, tradeId, documentType, status });
  return { trade: await getTradeReview(tradeId) };
}

/** The customer came: Pending or Confirmed -> Completed. */
export async function completeAppointment(tradeId: number, staffId: number) {
  const appointmentId = await withTransaction(async (conn) => {
    const trade = await lockInProgress(conn, tradeId, "attended");
    const [result] = await conn.execute<ResultSetHeader>(
      "UPDATE appointments SET status = 'Completed', decision_by = COALESCE(decision_by, ?) WHERE appointment_id = ? AND status IN ('Pending', 'Confirmed')",
      [staffId, trade.appointmentId],
    );
    if (result.affectedRows !== 1) throw new HttpError(409, "The appointment of this trade is not pending or confirmed.");
    return trade.appointmentId;
  });
  logEvent("appointment.completed", { staffId, tradeId, appointmentId });
  return { trade: await getTradeReview(tradeId) };
}
