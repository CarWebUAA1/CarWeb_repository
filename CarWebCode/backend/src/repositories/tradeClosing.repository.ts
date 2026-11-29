import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { ConflictError } from "../errors/HttpError.js";
import type { DocumentType, StaffMember } from "./trade.repository.js";

type Db = Pool | PoolConnection;
type SqlValue = string | number | boolean | null;

export const TRADE_STATUSES = ["In progress", "Pending approval", "Completed", "Rejected", "Cancelled"] as const;
export type InspectionResult = "Fit for sale" | "Needs repair" | "Spare parts only";
export type Condition = "Good" | "Fair" | "Poor";

/** The trade row, locked with FOR UPDATE by the action that will change it (D11). */
export interface LockedTrade {
  tradeId: number;
  tradeType: "Purchase" | "Sale";
  status: string;
  isActive: boolean;
  carId: number | null;
  appointmentId: number;
  employeeId: number;
  price: number | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  tradeDate: string;
}

/** One line of the D2 checklist ("inspection", "document:Proof of address", ...). */
export interface RequirementCheck {
  requirement: string;
  met: boolean;
}

export interface Inspection {
  inspectionId: number;
  inspectionDate: string;
  mechanicalCondition: Condition;
  exteriorCondition: Condition;
  interiorCondition: Condition;
  faults: string | null;
  damage: string | null;
  observations: string | null;
  result: InspectionResult;
}

export interface NewInspection {
  mechanicalCondition: Condition;
  exteriorCondition: Condition;
  interiorCondition: Condition;
  faults: string | null;
  damage: string | null;
  observations: string | null;
  result: InspectionResult;
}

/** Everything the contract shows (US-18), read with the transaction's connection. */
export interface ContractData {
  tradeId: number;
  tradeType: "Purchase" | "Sale";
  price: number | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  date: string | null;
  employeeName: string;
  client: { name: string | null; phone: string | null; email: string | null };
  car: { vin: string | null; plates: string | null; brand: string | null; model: string | null; year: number | null; mileage: number | null; color: string | null };
}

export interface TradeListItem {
  tradeId: number;
  tradeType: string;
  status: string;
  tradeDate: string;
  registeredAt: string | null;
  price: number | null;
  calculatedPrice: number | null;
  priceOverride: boolean;
  hasManagerComments: boolean;
  clientName: string;
  employeeId: number;
  employeeName: string;
  car: { carId: number | null; brand: string | null; model: string | null; year: number | null };
}

export const STALE_TRADE = "Another user already changed this trade; reload the page.";

const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const DATE = (column: string, alias: string) => `DATE_FORMAT(${column}, '%Y-%m-%d %H:%i:%s') AS ${alias}`;

/** SQL of flow 6 (closing a trade) and of the minimal flow 5 (inspection, documents, attended appointment). */
export class TradeClosingRepository {
  constructor(private readonly db: Pool) {}

  // ------------------------------------------------------------------ locks

  async lockTrade(conn: PoolConnection, tradeId: number): Promise<LockedTrade | null> {
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT trade_id, trade_type, status, is_active, car_id, appointment_id, employee_id, price,
              payment_method, payment_reference, ${DATE("trade_date", "trade_date")}
         FROM trades WHERE trade_id = ? FOR UPDATE`,
      [tradeId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      tradeId: Number(row["trade_id"]),
      tradeType: row["trade_type"],
      status: row["status"],
      isActive: Boolean(row["is_active"]),
      carId: num(row["car_id"]),
      appointmentId: Number(row["appointment_id"]),
      employeeId: Number(row["employee_id"]),
      price: num(row["price"]),
      paymentMethod: row["payment_method"] ?? null,
      paymentReference: row["payment_reference"] ?? null,
      tradeDate: row["trade_date"],
    };
  }

  async lockCarStatus(conn: PoolConnection, carId: number): Promise<string | null> {
    const [rows] = await conn.execute<RowDataPacket[]>("SELECT status FROM cars WHERE car_id = ? FOR UPDATE", [carId]);
    return rows[0] ? String(rows[0]["status"]) : null;
  }

  // ----------------------------------------------------------- conditional updates

  /**
   * D11: changes the status only if it is still `from`. Columns come from the services, never
   * from the request. 0 rows changed means someone else got there first: the caller rolls back.
   */
  async updateTradeStatus(
    conn: PoolConnection,
    tradeId: number,
    from: string,
    to: string,
    fields: Record<string, unknown> = {},
    rawSets: string[] = [],
  ): Promise<void> {
    const columns = Object.keys(fields);
    const sets = ["status = ?", ...columns.map((c) => `${c} = ?`), ...rawSets].join(", ");
    const [result] = await conn.execute<ResultSetHeader>(
      `UPDATE trades SET ${sets} WHERE trade_id = ? AND status = ?`,
      [to, ...columns.map((c) => (fields[c] ?? null) as SqlValue), tradeId, from],
    );
    if (result.affectedRows !== 1) throw new ConflictError(STALE_TRADE);
  }

  async updateCarStatus(conn: PoolConnection, carId: number, from: string, to: string, fields: Record<string, unknown> = {}): Promise<void> {
    const columns = Object.keys(fields);
    const sets = ["status = ?", ...columns.map((c) => `${c} = ?`)].join(", ");
    const [result] = await conn.execute<ResultSetHeader>(
      `UPDATE cars SET ${sets} WHERE car_id = ? AND status = ?`,
      [to, ...columns.map((c) => (fields[c] ?? null) as SqlValue), carId, from],
    );
    if (result.affectedRows !== 1) throw new ConflictError("Another user already changed this car; reload the page.");
  }

  /** The customer's car of a rejected or cancelled sale stays "Pending evaluation" and out of stock. */
  async markOutOfStock(conn: PoolConnection, carId: number): Promise<void> {
    await conn.execute("UPDATE cars SET inventory_status = 'Out of stock' WHERE car_id = ? AND status = 'Pending evaluation'", [carId]);
  }

  // -------------------------------------------------------------- requirements (D2)

  /** The D2 checklist of a trade, and the calculated price of its breakdown. */
  async requirements(db: Db, trade: { tradeId: number; carId: number | null; tradeDate: string }): Promise<{ checks: RequirementCheck[]; calculatedPrice: number | null }> {
    const checks: RequirementCheck[] = [];

    const [inspections] = await db.execute<RowDataPacket[]>(
      "SELECT inspection_id FROM inspections WHERE car_id = ? AND inspection_date >= ? LIMIT 1",
      [trade.carId, trade.tradeDate],
    );
    checks.push({ requirement: "inspection", met: inspections.length > 0 });

    const [documents] = await db.execute<RowDataPacket[]>(
      "SELECT document_type, status FROM documents WHERE trade_id = ? ORDER BY document_id",
      [trade.tradeId],
    );
    for (const d of documents) checks.push({ requirement: `document:${d["document_type"]}`, met: d["status"] === "Received" });

    const [breakdowns] = await db.execute<RowDataPacket[]>("SELECT final_price FROM price_breakdowns WHERE trade_id = ?", [trade.tradeId]);
    checks.push({ requirement: "price_breakdown", met: breakdowns.length > 0 });

    const [cars] = await db.execute<RowDataPacket[]>("SELECT vin FROM cars WHERE car_id = ?", [trade.carId]);
    checks.push({ requirement: "vin", met: typeof cars[0]?.["vin"] === "string" && cars[0]["vin"].trim() !== "" });

    return { checks, calculatedPrice: num(breakdowns[0]?.["final_price"]) };
  }

  // ------------------------------------------------------------------- contracts

  async contractData(conn: PoolConnection, tradeId: number): Promise<ContractData | null> {
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT t.trade_id, t.trade_type, t.price, t.payment_method, t.payment_reference,
              ${DATE("COALESCE(t.registered_at, NOW())", "contract_date")},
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
    if (!row) return null;
    return {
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
  }

  async findContract(db: Db, tradeId: number): Promise<{ contractNumber: string; generatedAt: string; pdfPath: string | null } | null> {
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT contract_number, ${DATE("generated_at", "generated_at")}, pdf_path FROM contracts WHERE trade_id = ?`,
      [tradeId],
    );
    const row = rows[0];
    return row ? { contractNumber: row["contract_number"], generatedAt: row["generated_at"], pdfPath: row["pdf_path"] ?? null } : null;
  }

  /** D5: one contract per trade. Regenerating keeps the number and replaces the PDF and generated_at. */
  async saveContract(conn: PoolConnection, tradeId: number, contractNumber: string, pdfPath: string, isNew: boolean): Promise<void> {
    if (isNew) {
      await conn.execute(
        "INSERT INTO contracts (contract_number, trade_id, generated_at, pdf_path) VALUES (?, ?, NOW(), ?)",
        [contractNumber, tradeId, pdfPath],
      );
    } else {
      await conn.execute("UPDATE contracts SET generated_at = NOW(), pdf_path = ? WHERE trade_id = ?", [pdfPath, tradeId]);
    }
  }

  // ------------------------------------------------------------ approval (D7)

  async latestInspection(db: Db, carId: number | null): Promise<Inspection | null> {
    if (carId === null) return null;
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT inspection_id, ${DATE("inspection_date", "inspection_date")}, mechanical_condition, exterior_condition,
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

  /** stock_movements is append-only (two triggers); the composite key requires a Manager. */
  async insertCarMovement(conn: PoolConnection, carId: number, managerId: number, type: "In" | "Out", reason: "Purchase" | "Sale"): Promise<void> {
    await conn.execute(
      "INSERT INTO stock_movements (car_id, manager_id, manager_role, movement_type, reason) VALUES (?, ?, 'Manager', ?, ?)",
      [carId, managerId, type, reason],
    );
  }

  async insertReceipt(conn: PoolConnection, receiptNumber: string, tradeId: number, amount: number): Promise<void> {
    await conn.execute("INSERT INTO receipts (receipt_number, trade_id, issue_date, amount) VALUES (?, ?, NOW(), ?)", [receiptNumber, tradeId, amount]);
  }

  async findReceipt(db: Db, tradeId: number): Promise<{ receiptNumber: string; issueDate: string; amount: number } | null> {
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT receipt_number, ${DATE("issue_date", "issue_date")}, amount FROM receipts WHERE trade_id = ?`,
      [tradeId],
    );
    const row = rows[0];
    return row ? { receiptNumber: row["receipt_number"], issueDate: row["issue_date"], amount: Number(row["amount"]) } : null;
  }

  async managers(db: Db = this.db): Promise<StaffMember[]> {
    const [rows] = await db.execute<RowDataPacket[]>("SELECT staff_id, name, email FROM staff WHERE role = 'Manager' ORDER BY staff_id");
    return rows.map((r) => ({ staffId: Number(r["staff_id"]), name: r["name"], email: r["email"] }));
  }

  // -------------------------------------------------------------------- list

  async list(filter: { status: string | null; employeeId: number | null }): Promise<TradeListItem[]> {
    const where: string[] = [];
    const params: SqlValue[] = [];
    if (filter.status !== null) {
      where.push("t.status = ?");
      params.push(filter.status);
    }
    if (filter.employeeId !== null) {
      where.push("t.employee_id = ?");
      params.push(filter.employeeId);
    }
    const [rows] = await this.db.execute<RowDataPacket[]>(
      `SELECT t.trade_id, t.trade_type, t.status, t.price, t.price_override, t.manager_comments, t.employee_id,
              ${DATE("t.trade_date", "trade_date")}, ${DATE("t.registered_at", "registered_at")},
              a.client_name, s.name AS employee_name, pb.final_price,
              c.car_id, c.brand, c.model, c.year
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
    return rows.map((r) => ({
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
    }));
  }

  // ------------------------------------------------------- minimal flow 5

  async insertInspection(conn: PoolConnection, carId: number, i: NewInspection): Promise<number> {
    const [result] = await conn.execute<ResultSetHeader>(
      `INSERT INTO inspections (car_id, inspection_date, mechanical_condition, exterior_condition, interior_condition,
                                faults, damage, observations, result)
       VALUES (?, NOW(), ?, ?, ?, ?, ?, ?, ?)`,
      [carId, i.mechanicalCondition, i.exteriorCondition, i.interiorCondition, i.faults, i.damage, i.observations, i.result],
    );
    return result.insertId;
  }

  /** Returns false when the trade does not require that document. */
  async setDocumentStatus(conn: PoolConnection, tradeId: number, documentType: DocumentType, status: "Pending" | "Received" | "Rejected"): Promise<boolean> {
    const [result] = await conn.execute<ResultSetHeader>(
      "UPDATE documents SET status = ?, received_date = IF(? = 'Received', NOW(), NULL) WHERE trade_id = ? AND document_type = ?",
      [status, status, tradeId, documentType],
    );
    return result.affectedRows === 1;
  }

  /** The customer came: Pending or Confirmed -> Completed. Returns false if it was in another status. */
  async completeAppointment(conn: PoolConnection, appointmentId: number, staffId: number): Promise<boolean> {
    const [result] = await conn.execute<ResultSetHeader>(
      "UPDATE appointments SET status = 'Completed', decision_by = COALESCE(decision_by, ?) WHERE appointment_id = ? AND status IN ('Pending', 'Confirmed')",
      [staffId, appointmentId],
    );
    return result.affectedRows === 1;
  }
}
