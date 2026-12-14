import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { HttpError } from "../errors/HttpError.js";
import { ACTIVE_APPOINTMENT, type AppointmentListItem, type NewAppointment, type StatusAction } from "../models/appointment.model.js";
import { createManageToken, hashManageToken } from "../utils/manageToken.js";
import { fromSqlDatetime } from "../utils/schedule.js";
import { isDuplicateEntry, num, sqlDate, withTransaction } from "../utils/transaction.js";
import { cancelLinkedTrade, notifyStaff } from "./trade.service.js";

const TWO_HOURS = 2 * 60 * 60 * 1000;
const NOT_FOUND = "appointment has not been found";

/** The customer asks for an appointment; the token of the manage link is returned only once. */
export async function createAppointment(input: NewAppointment) {
  const { token, hash } = createManageToken();
  try {
    const appointmentId = await withTransaction(async (conn) => {
      // A sale evaluation may have no car yet; any other appointment needs an available one.
      if (input.carId !== null) {
        const [cars] = await conn.execute<RowDataPacket[]>("SELECT status FROM cars WHERE car_id = ? FOR UPDATE", [input.carId]);
        if (!cars[0]) throw new HttpError(404, "Car not found");
        if (cars[0]["status"] !== "Available") throw new HttpError(409, "The car is not available for appointments");
      }
      const [result] = await conn.execute<ResultSetHeader>(
        `INSERT INTO appointments (client_name, client_phone, client_email, manage_token_hash, car_id, appointment_type, appointment_datetime)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [input.clientName, input.clientPhone, input.clientEmail, hash, input.carId, input.appointmentType, input.appointmentDatetime],
      );
      return result.insertId;
    });
    return { appointmentId, status: "Pending", manageToken: token };
  } catch (error) {
    // UNIQUE (client_email, appointment_datetime)
    if (isDuplicateEntry(error)) throw new HttpError(409, "You already have an appointment at this date and time");
    throw error;
  }
}

// ------------------------------------------------------------------ staff

export async function listAppointments(): Promise<AppointmentListItem[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT a.appointment_id, a.client_name, a.client_phone, a.client_email, a.car_id,
            IF(c.car_id IS NULL, NULL, CONCAT(c.brand, ' ', c.model, ' ', c.year)) AS car,
            a.appointment_type, ${sqlDate("a.appointment_datetime", "appointment_datetime")}, a.status,
            a.employee_id, s.name AS employee_name, ${sqlDate("a.created_at", "created_at")}
       FROM appointments a
       LEFT JOIN cars c ON c.car_id = a.car_id
       LEFT JOIN staff s ON s.staff_id = a.employee_id
      ORDER BY a.appointment_datetime DESC`,
  );
  return rows.map((r) => ({
    appointmentId: r["appointment_id"],
    clientName: r["client_name"],
    clientPhone: r["client_phone"],
    clientEmail: r["client_email"],
    carId: r["car_id"],
    car: r["car"],
    appointmentType: r["appointment_type"],
    appointmentDatetime: r["appointment_datetime"],
    status: r["status"],
    employeeId: r["employee_id"],
    employeeName: r["employee_name"],
    createdAt: r["created_at"],
  }));
}

/** Confirm, reject or cancel. Rejecting or cancelling also cancels the request made with it (D9). */
export async function updateAppointmentStatus(appointmentId: number, status: StatusAction, staffId: number, reason?: string): Promise<void> {
  if (status !== "Confirmed" && !reason) throw new HttpError(409, "A reason is required to reject or cancel an appointment");
  const updated = await withTransaction(async (conn) => {
    const [result] = await conn.execute<ResultSetHeader>(
      `UPDATE appointments
          SET status = ?, decision_by = ?, cancel_reason = ?,
              -- whoever confirms becomes the responsible employee, unless one was already assigned
              employee_id = IF(? = 'Confirmed', COALESCE(employee_id, ?), employee_id)
        WHERE appointment_id = ?
          AND (status = 'Pending' OR (status = 'Confirmed' AND ? = 'Cancelled'))`,
      [status, staffId, status === "Confirmed" ? null : (reason ?? null), status, staffId, appointmentId, status],
    );
    if (result.affectedRows === 0) return false;
    if (status !== "Confirmed") await cancelLinkedTrade(conn, appointmentId);
    return true;
  });
  if (!updated) throw new HttpError(409, "Appointment not found or its current status does not allow this action");
}

export async function rescheduleAppointment(appointmentId: number, appointmentDatetime: string): Promise<void> {
  // The LEFT JOIN finds another active appointment of the same customer at the new time.
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE appointments AS current
       LEFT JOIN appointments AS existing
         ON existing.client_email = current.client_email
        AND existing.appointment_datetime = ?
        AND existing.status IN ('Pending', 'Confirmed')
        AND existing.appointment_id <> current.appointment_id
        SET current.appointment_datetime = ?
      WHERE current.appointment_id = ? AND current.status IN ('Pending', 'Confirmed') AND existing.appointment_id IS NULL`,
    [appointmentDatetime, appointmentDatetime, appointmentId],
  );
  if (result.affectedRows === 0) throw new HttpError(409, "Appointment not found or its current status does not allow rescheduling");
}

// --------------------------------------------- customer (token of the manage link)

/** Wrong id or wrong token: the same 404, so nobody can guess other appointments. Locked. */
async function lockOwnAppointment(conn: PoolConnection, id: number, token: string, action: string) {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT client_email, employee_id, car_id, status, appointment_type, ${sqlDate("appointment_datetime", "appointment_datetime")}
       FROM appointments WHERE appointment_id = ? AND manage_token_hash = ? FOR UPDATE`,
    [id, hashManageToken(token)],
  );
  const appointment = rows[0];
  if (!appointment) throw new HttpError(404, NOT_FOUND);
  if (!ACTIVE_APPOINTMENT.includes(appointment["status"])) {
    throw new HttpError(409, `an appointment with status ${appointment["status"]} cannot be ${action}`);
  }
  return appointment;
}

const logAppointment = (conn: PoolConnection, email: string, id: number, action: string, previous: string, next: string | null = null) =>
  conn.execute(
    "INSERT INTO appointment_logs (client_email, appointment_id, action, previous_datetime, new_datetime) VALUES (?, ?, ?, ?, ?)",
    [email, id, action, previous, next],
  );

/** What the customer sees on the "manage your appointment" page. */
export async function getManagedAppointment(id: number, token: string) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT a.appointment_id, a.client_name, a.appointment_type, a.status, a.cancel_reason,
            ${sqlDate("a.appointment_datetime", "appointment_datetime")}, a.car_id,
            IF(c.car_id IS NULL, NULL, CONCAT(c.brand, ' ', c.model, ' ', c.year)) AS car
       FROM appointments a LEFT JOIN cars c ON c.car_id = a.car_id
      WHERE a.appointment_id = ? AND a.manage_token_hash = ?`,
    [id, hashManageToken(token)],
  );
  const a = rows[0];
  if (!a) throw new HttpError(404, NOT_FOUND);

  // The sale request created from this appointment, if any (OfferMyCarForSale).
  const [trades] = await pool.execute<RowDataPacket[]>(
    `SELECT trade_id, status, estimated_price, listing_price, ${sqlDate("last_price_edit", "last_price_edit")}
       FROM trades WHERE appointment_id = ? AND trade_type = 'Sale' ORDER BY trade_id DESC LIMIT 1`,
    [id],
  );
  const trade = trades[0];
  const active = ACTIVE_APPOINTMENT.includes(a["status"]);
  return {
    appointmentId: a["appointment_id"],
    clientName: a["client_name"],
    appointmentType: a["appointment_type"],
    appointmentDatetime: a["appointment_datetime"],
    status: a["status"],
    cancelReason: a["cancel_reason"],
    carId: a["car_id"],
    car: a["car"],
    canCancel: active,
    canModify: active && fromSqlDatetime(a["appointment_datetime"]).getTime() - Date.now() >= TWO_HOURS,
    saleOffer: trade
      ? {
          tradeId: trade["trade_id"],
          status: trade["status"],
          estimatedPrice: num(trade["estimated_price"]),
          listingPrice: num(trade["listing_price"]),
          lastPriceEdit: trade["last_price_edit"],
        }
      : null,
  };
}

/** Moves the appointment; it goes back to Pending. The change, the notification and the log save together. */
export function modifyAppointment(id: number, token: string, newSlot: string) {
  return withTransaction(async (conn) => {
    const appointment = await lockOwnAppointment(conn, id, token, "modified");

    // D3: a purchase appointment must stay within the 72 hours the car is reserved.
    if (appointment["appointment_type"] === "Purchase") {
      const [reservations] = await conn.execute<RowDataPacket[]>(
        `SELECT ${sqlDate("reserved_until", "reserved_until")} FROM trades
          WHERE appointment_id = ? AND is_active = TRUE AND trade_type = 'Purchase' AND reserved_until IS NOT NULL`,
        [id],
      );
      const reservedUntil: string | undefined = reservations[0]?.["reserved_until"];
      if (reservedUntil && newSlot > reservedUntil) {
        throw new HttpError(422, `your car is reserved until ${reservedUntil}; please choose a time before then`);
      }
    }

    const previousSlot: string = appointment["appointment_datetime"];
    if (fromSqlDatetime(previousSlot).getTime() - Date.now() < TWO_HOURS) {
      throw new HttpError(409, "appointments cannot be changed less than 2 hours before, please call the dealership");
    }
    if (previousSlot === newSlot) throw new HttpError(400, "the new time is the same as the current one");

    // Taken if the customer already has an appointment then, or the car or the employee is busy.
    const [taken] = await conn.execute<RowDataPacket[]>(
      `SELECT appointment_id FROM appointments
        WHERE appointment_datetime = ? AND appointment_id <> ?
          AND (client_email = ? OR (status IN ('Pending', 'Confirmed') AND (car_id = ? OR employee_id = ?)))`,
      [newSlot, id, appointment["client_email"], appointment["car_id"], appointment["employee_id"]],
    );
    if (taken[0]) throw new HttpError(409, "the new time slot is not available, please choose another one");

    await conn.execute("UPDATE appointments SET appointment_datetime = ?, status = 'Pending', decision_by = NULL WHERE appointment_id = ?", [newSlot, id]);
    if (appointment["employee_id"]) {
      await notifyStaff(conn, appointment["employee_id"], `Appointment ${id} was moved from ${previousSlot} to ${newSlot}`);
    }
    await logAppointment(conn, appointment["client_email"], id, "Modified", previousSlot, newSlot);
    return { message: "appointment has been modified", appointmentId: id, previousDatetime: previousSlot, newDatetime: newSlot, status: "Pending" };
  });
}

/** Cancels the appointment and (D9) the request made with it, freeing a reserved car. */
export function cancelAppointment(id: number, token: string, reason: string | null) {
  return withTransaction(async (conn) => {
    const appointment = await lockOwnAppointment(conn, id, token, "cancelled");
    await conn.execute("UPDATE appointments SET status = 'Cancelled', cancel_reason = ? WHERE appointment_id = ?", [reason, id]);
    const linkedTrade = await cancelLinkedTrade(conn, id);
    if (appointment["employee_id"]) {
      await notifyStaff(
        conn,
        appointment["employee_id"],
        `Appointment ${id} on ${appointment["appointment_datetime"]} was cancelled by the customer${reason ? `: ${reason}` : ""}`,
      );
    }
    await logAppointment(conn, appointment["client_email"], id, "Cancelled", appointment["appointment_datetime"]);
    return { message: "appointment has been cancelled", appointmentId: id, status: "Cancelled", cancelledTradeId: linkedTrade?.tradeId ?? null };
  });
}
