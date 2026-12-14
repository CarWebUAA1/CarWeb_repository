import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { PRICING } from "../config/pricing.js";
import { HttpError } from "../errors/HttpError.js";
import type { DocumentType, LockedTrade, NewTrade, PriceBreakdown, PriceLine, StaffMember, TradeDetails } from "../models/trade.model.js";
import { logEvent, sendMail } from "../utils/logger.js";
import { hashManageToken } from "../utils/manageToken.js";
import { num, parsePhotos, sqlDate, withTransaction } from "../utils/transaction.js";

type Db = Pool | PoolConnection;

/** D7: a customer (one email) can have at most this many active trades. */
export const MAX_ACTIVE_TRADES_PER_CLIENT = 3;
export const TOO_MANY_TRADES = `You already have ${MAX_ACTIVE_TRADES_PER_CLIENT} requests in progress. Finish or cancel one before starting another.`;
export const NO_EMPLOYEES = "There are no employees available to take your request right now.";

const DETAILS_SQL = `
  SELECT t.trade_id, t.trade_type, t.status, t.is_active, t.payment_method, t.price, t.estimated_price,
         t.listing_price, t.employee_id, t.manager_id, t.payment_reference, t.price_override,
         t.manager_comments, t.rejection_reason, t.cancel_reason,
         ${sqlDate("t.trade_date", "trade_date")}, ${sqlDate("t.reserved_until", "reserved_until")},
         ${sqlDate("t.registered_at", "registered_at")}, ${sqlDate("t.decided_at", "decided_at")},
         s.name AS employee_name, s.email AS employee_email,
         c.car_id, c.vin, c.plates, c.brand, c.model, c.year, c.mileage, c.color,
         c.status AS car_status, c.inventory_status, c.photos,
         a.appointment_id, a.appointment_type, a.status AS appointment_status,
         ${sqlDate("a.appointment_datetime", "appointment_datetime")}, a.client_name, a.client_phone, a.client_email,
         pb.base_price, pb.mileage_adjustment, pb.damage_adjustment, pb.charges, pb.discounts, pb.final_price
    FROM trades t
    JOIN appointments a ON a.appointment_id = t.appointment_id
    JOIN staff s ON s.staff_id = t.employee_id
    JOIN cars c ON c.car_id = t.car_id
    LEFT JOIN price_breakdowns pb ON pb.trade_id = t.trade_id`;

async function toDetails(row: RowDataPacket, db: Db): Promise<TradeDetails> {
  const [documents] = await db.execute<RowDataPacket[]>(
    "SELECT document_type, status FROM documents WHERE trade_id = ? ORDER BY document_id",
    [row["trade_id"]],
  );
  return {
    tradeId: row["trade_id"],
    tradeType: row["trade_type"],
    status: row["status"],
    isActive: Boolean(row["is_active"]),
    paymentMethod: row["payment_method"] ?? null,
    price: num(row["price"]),
    estimatedPrice: num(row["estimated_price"]),
    listingPrice: num(row["listing_price"]),
    tradeDate: row["trade_date"],
    reservedUntil: row["reserved_until"] ?? null,
    employeeId: row["employee_id"],
    employeeName: row["employee_name"],
    employeeEmail: row["employee_email"],
    paymentReference: row["payment_reference"] ?? null,
    priceOverride: Boolean(row["price_override"]),
    managerComments: row["manager_comments"] ?? null,
    rejectionReason: row["rejection_reason"] ?? null,
    cancelReason: row["cancel_reason"] ?? null,
    registeredAt: row["registered_at"] ?? null,
    decidedAt: row["decided_at"] ?? null,
    managerId: num(row["manager_id"]),
    car: {
      carId: row["car_id"],
      vin: row["vin"],
      plates: row["plates"] ?? null,
      brand: row["brand"],
      model: row["model"],
      year: Number(row["year"]),
      mileage: Number(row["mileage"]),
      color: row["color"],
      status: row["car_status"],
      inventoryStatus: row["inventory_status"],
      photos: parsePhotos(row["photos"]),
    },
    appointment: {
      appointmentId: row["appointment_id"],
      appointmentType: row["appointment_type"],
      appointmentDatetime: row["appointment_datetime"],
      status: row["appointment_status"],
      clientName: row["client_name"],
      clientPhone: row["client_phone"],
      clientEmail: row["client_email"],
    },
    breakdown:
      row["final_price"] === null || row["final_price"] === undefined
        ? null
        : {
            basePrice: Number(row["base_price"]),
            mileageAdjustment: Number(row["mileage_adjustment"]),
            damageAdjustment: Number(row["damage_adjustment"]),
            charges: Number(row["charges"]),
            discounts: Number(row["discounts"]),
            finalPrice: Number(row["final_price"]),
          },
    documents: documents.map((d) => ({ documentType: d["document_type"], status: d["status"] })),
  };
}

export async function findTradeDetails(tradeId: number, db: Db = pool): Promise<TradeDetails | null> {
  const [rows] = await db.execute<RowDataPacket[]>(`${DETAILS_SQL} WHERE t.trade_id = ?`, [tradeId]);
  return rows[0] ? toDetails(rows[0], db) : null;
}

/**
 * The saved breakdown (price_breakdowns keeps only totals) in the same shape the quote
 * returns, so the frontend shows both with the same component.
 */
export function savedBreakdown(details: TradeDetails): PriceBreakdown | null {
  const b = details.breakdown;
  if (!b) return null;
  const line = (concept: string, amount: number): PriceLine[] => (amount === 0 ? [] : [{ concept, amount }]);
  return {
    basePrice: b.basePrice,
    adjustments: [...line("Mileage adjustment", b.mileageAdjustment), ...line("Tires and damage", b.damageAdjustment)],
    charges: line("Charges", b.charges),
    discounts: line("Discounts", b.discounts),
    mileageAdjustment: b.mileageAdjustment,
    damageAdjustment: b.damageAdjustment,
    totalCharges: b.charges,
    totalDiscounts: b.discounts,
    finalPrice: b.finalPrice,
    // A sale is an estimate until the inspection sets its price (flow 5).
    isEstimate: details.tradeType === "Sale" && details.price === null,
    currency: PRICING.currency,
  };
}

// ------------------------------------------------- shared by the trade flows

/** D7: active trades of a customer, by email (ignoring case). */
export async function countActiveTrades(email: string, db: Db = pool): Promise<number> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM trades t JOIN appointments a ON a.appointment_id = t.appointment_id
      WHERE t.is_active = TRUE AND LOWER(a.client_email) = LOWER(?)`,
    [email.trim()],
  );
  return Number(rows[0]?.["total"] ?? 0);
}

const toStaff = (r: RowDataPacket): StaffMember => ({ staffId: Number(r["staff_id"]), name: r["name"], email: r["email"] });

/** D2: the Employee with the fewest active trades; on a tie, the lowest staff_id. */
export async function pickEmployee(conn: PoolConnection): Promise<StaffMember> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT s.staff_id, s.name, s.email
       FROM staff s LEFT JOIN trades t ON t.employee_id = s.staff_id AND t.is_active = TRUE
      WHERE s.role = 'Employee'
      GROUP BY s.staff_id, s.name, s.email
      ORDER BY COUNT(t.trade_id), s.staff_id
      LIMIT 1`,
  );
  if (!rows[0]) throw new HttpError(503, NO_EMPLOYEES);
  return toStaff(rows[0]);
}

export async function findStaff(db: Db, staffId: number): Promise<StaffMember | null> {
  const [rows] = await db.execute<RowDataPacket[]>("SELECT staff_id, name, email FROM staff WHERE staff_id = ?", [staffId]);
  return rows[0] ? toStaff(rows[0]) : null;
}

export async function managers(): Promise<StaffMember[]> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT staff_id, name, email FROM staff WHERE role = 'Manager' ORDER BY staff_id");
  return rows.map(toStaff);
}

export async function notifyStaff(db: Db, staffId: number, message: string): Promise<void> {
  await db.execute("INSERT INTO notifications (staff_id, message) VALUES (?, ?)", [staffId, message.slice(0, 255)]);
}

/** Locks the trade row (FOR UPDATE) for the action that will change it (D11). */
export async function lockTrade(conn: PoolConnection, tradeId: number): Promise<LockedTrade> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT trade_id, trade_type, status, car_id, appointment_id, price, payment_method, payment_reference,
            ${sqlDate("trade_date", "trade_date")}
       FROM trades WHERE trade_id = ? FOR UPDATE`,
    [tradeId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "Trade not found");
  return {
    tradeId: Number(row["trade_id"]),
    tradeType: row["trade_type"],
    status: row["status"],
    carId: num(row["car_id"]),
    appointmentId: Number(row["appointment_id"]),
    price: num(row["price"]),
    paymentMethod: row["payment_method"] ?? null,
    paymentReference: row["payment_reference"] ?? null,
    tradeDate: row["trade_date"],
  };
}

/** Inserts a trade "In progress" with its required documents. */
export async function insertTrade(conn: PoolConnection, t: NewTrade, documents: DocumentType[]): Promise<number> {
  // trade_date and reserved_until come from the same NOW(), so the CHECK
  // "reserved_until <= trade_date + 72 h" always holds.
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO trades
       (appointment_id, employee_id, car_id, trade_type, payment_method, status,
        price, estimated_price, listing_price, trade_date, reserved_until)
     VALUES (?, ?, ?, ?, ?, 'In progress', ?, ?,
             COALESCE(?, (SELECT sale_price FROM cars WHERE car_id = ?)),
             NOW(), IF(?, NOW() + INTERVAL 72 HOUR, NULL))`,
    [t.appointmentId, t.employeeId, t.carId, t.tradeType, t.paymentMethod, t.price, t.estimatedPrice, t.listingPrice, t.carId, t.reserve72Hours],
  );
  for (const type of documents) {
    await conn.execute("INSERT INTO documents (trade_id, document_type, status) VALUES (?, ?, 'Pending')", [result.insertId, type]);
  }
  return result.insertId;
}

/** Cancels an appointment that still takes a slot (Pending or Confirmed). */
async function cancelActiveAppointment(conn: PoolConnection, appointmentId: number, reason: string): Promise<void> {
  await conn.execute(
    "UPDATE appointments SET status = 'Cancelled', cancel_reason = ? WHERE appointment_id = ? AND status IN ('Pending', 'Confirmed')",
    [reason, appointmentId],
  );
}

/**
 * D9: when an appointment is cancelled or rejected, the active trade created from it is
 * cancelled too, inside the SAME transaction; a reserved car goes back to the catalog.
 */
export async function cancelLinkedTrade(conn: PoolConnection, appointmentId: number): Promise<{ tradeId: number; carReleased: boolean } | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    "SELECT trade_id, trade_type, car_id FROM trades WHERE appointment_id = ? AND is_active = TRUE AND status = 'In progress' FOR UPDATE",
    [appointmentId],
  );
  const row = rows[0];
  if (!row) return null;
  const tradeId = Number(row["trade_id"]);
  await conn.execute("UPDATE trades SET status = 'Cancelled', is_active = FALSE WHERE trade_id = ?", [tradeId]);
  let carReleased = false;
  if (row["trade_type"] === "Purchase" && row["car_id"] !== null) {
    const [result] = await conn.execute<ResultSetHeader>("UPDATE cars SET status = 'Available' WHERE car_id = ? AND status = 'Reserved'", [row["car_id"]]);
    carReleased = result.affectedRows === 1;
  }
  return { tradeId, carReleased };
}

// --------------------------------------------- customer side (manage link)

async function findCustomerTrade(appointmentId: number, token: string): Promise<TradeDetails> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `${DETAILS_SQL} WHERE t.appointment_id = ? AND a.manage_token_hash = ? ORDER BY t.trade_id DESC LIMIT 1`,
    [appointmentId, hashManageToken(token)],
  );
  // A wrong id or token gives the same 404.
  if (!rows[0]) throw new HttpError(404, "Request not found");
  return toDetails(rows[0], pool);
}

/** What the customer sees of their request (no contact data, no other trades). */
export async function getCustomerRequest(appointmentId: number, token: string) {
  const d = await findCustomerTrade(appointmentId, token);
  return {
    tradeId: d.tradeId,
    tradeType: d.tradeType,
    status: d.status,
    paymentMethod: d.paymentMethod,
    reservedUntil: d.reservedUntil,
    price: d.price,
    estimatedPrice: d.estimatedPrice,
    listingPrice: d.listingPrice,
    car: { brand: d.car.brand, model: d.car.model, year: d.car.year, photos: d.car.photos },
    appointment: {
      appointmentId: d.appointment.appointmentId,
      appointmentType: d.appointment.appointmentType,
      appointmentDatetime: d.appointment.appointmentDatetime,
      status: d.appointment.status,
    },
    breakdown: savedBreakdown(d),
    documents: d.documents,
    canCancel: d.isActive && d.status === "In progress",
  };
}

/** The customer cancels their request: the trade, its appointment and (for a purchase) the reservation. */
export async function cancelCustomerRequest(appointmentId: number, token: string) {
  const d = await findCustomerTrade(appointmentId, token);
  if (!d.isActive || d.status !== "In progress") throw new HttpError(409, `A request with status ${d.status} cannot be cancelled.`);

  const cancelled = await withTransaction(async (conn) => {
    const linked = await cancelLinkedTrade(conn, appointmentId);
    // Someone (the 72-hour job, the staff) got there first.
    if (!linked || linked.tradeId !== d.tradeId) throw new HttpError(409, "This request is no longer in progress.");
    await cancelActiveAppointment(conn, appointmentId, "Cancelled by the customer");
    await conn.execute(
      "INSERT INTO appointment_logs (client_email, appointment_id, action, previous_datetime) VALUES (?, ?, 'Cancelled', ?)",
      [d.appointment.clientEmail, appointmentId, d.appointment.appointmentDatetime],
    );
    await notifyStaff(conn, d.employeeId, `Request ${d.tradeId} was cancelled by the customer`);
    return linked;
  });

  const carName = `${d.car.brand} ${d.car.model} ${d.car.year}`;
  sendMail({
    to: d.appointment.clientEmail,
    subject: `Your request for the ${carName} was cancelled`,
    text: `Hello ${d.appointment.clientName},\n\nWe cancelled your request ${d.tradeId} and its appointment on ${d.appointment.appointmentDatetime}, as you asked.\n\nCarWeb`,
  });
  sendMail({
    to: d.employeeEmail,
    subject: `Request ${d.tradeId} cancelled by the customer`,
    text: `Hello ${d.employeeName},\n\nThe customer cancelled request ${d.tradeId} (${carName}).${cancelled.carReleased ? " The car is back in the catalog." : ""}\n\nCarWeb`,
  });
  logEvent("trade.cancelled_by_client", { appointmentId, tradeId: d.tradeId, carId: d.car.carId, price: d.price ?? d.estimatedPrice });
  return { tradeId: d.tradeId, status: "Cancelled", carReleased: cancelled.carReleased };
}

// ------------------------------------------------------------ 72-hour job

/**
 * D4: releases Purchase trades still "In progress" whose 72 hours are over, unless their
 * appointment was already attended (Completed). Each trade is released in its own transaction
 * and every update is conditional, so running it twice changes nothing the second time.
 */
export async function releaseExpiredReservations() {
  const expired = `t.trade_type = 'Purchase' AND t.status = 'In progress' AND t.is_active = TRUE
    AND t.reserved_until IS NOT NULL AND t.reserved_until < NOW() AND a.status <> 'Completed'`;
  const [candidates] = await pool.query<RowDataPacket[]>(
    `SELECT t.trade_id FROM trades t JOIN appointments a ON a.appointment_id = t.appointment_id WHERE ${expired}`,
  );

  const released = [];
  for (const candidate of candidates) {
    const row = await withTransaction(async (conn) => {
      // Locks the row and checks again: another run (or the customer) may have changed it meanwhile.
      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT t.trade_id, t.appointment_id, t.car_id, t.spare_part_id, t.price, a.client_email, s.email AS employee_email
           FROM trades t
           JOIN appointments a ON a.appointment_id = t.appointment_id
           JOIN staff s ON s.staff_id = t.employee_id
          WHERE t.trade_id = ? AND ${expired}
          FOR UPDATE`,
        [candidate["trade_id"]],
      );
      const r = rows[0];
      if (!r) return null;
      await conn.execute("UPDATE trades SET status = 'Cancelled', is_active = FALSE WHERE trade_id = ?", [r["trade_id"]]);
      if (r["car_id"] !== null) await conn.execute("UPDATE cars SET status = 'Available' WHERE car_id = ? AND status = 'Reserved'", [r["car_id"]]);
      if (r["spare_part_id"] !== null) {
        await conn.execute("UPDATE spare_parts SET status = 'Available' WHERE part_id = ? AND status = 'Reserved'", [r["spare_part_id"]]);
      }
      await cancelActiveAppointment(conn, Number(r["appointment_id"]), "Reservation expired (72 h)");
      return r;
    });
    if (!row) continue;

    const tradeId = Number(row["trade_id"]);
    sendMail({
      to: row["client_email"],
      subject: `Your reservation ${tradeId} expired`,
      text: `Hello,\n\nThe 72 hours of your reservation ${tradeId} are over, so we cancelled it and its appointment. You can request the car again from the catalog if it is still available.\n\nCarWeb`,
    });
    sendMail({
      to: row["employee_email"],
      subject: `Reservation ${tradeId} expired`,
      text: `Hello,\n\nReservation ${tradeId} expired after 72 hours and was cancelled.${row["car_id"] ? ` Car ${row["car_id"]} is back in the catalog.` : ""}\n\nCarWeb`,
    });
    logEvent("trade.reservation_expired", {
      appointmentId: Number(row["appointment_id"]),
      tradeId,
      carId: num(row["car_id"]),
      sparePartId: num(row["spare_part_id"]),
      price: num(row["price"]),
    });
    released.push(tradeId);
  }
  return released;
}
