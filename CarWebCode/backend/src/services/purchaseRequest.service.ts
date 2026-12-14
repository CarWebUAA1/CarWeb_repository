import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { HttpError } from "../errors/HttpError.js";
import { REQUIRED_DOCUMENTS, type PaymentMethod } from "../models/trade.model.js";
import { logEvent, sendMail } from "../utils/logger.js";
import { createManageToken, manageLink } from "../utils/manageToken.js";
import { businessSlots, toSqlDatetime } from "../utils/schedule.js";
import { isDuplicateEntry, withTransaction } from "../utils/transaction.js";
import { quoteCar, saveBreakdown } from "./pricing.service.js";
import {
  countActiveTrades,
  findTradeDetails,
  insertTrade,
  MAX_ACTIVE_TRADES_PER_CLIENT,
  notifyStaff,
  pickEmployee,
  TOO_MANY_TRADES,
} from "./trade.service.js";

// US-09 Request to buy a car.

const RESERVATION_HOURS = 72;
const CAR_TAKEN = "This car was just reserved by someone else.";
const SLOT_TAKEN = "That time is no longer available, please choose another one.";

export interface PurchaseRequestInput {
  carId: number;
  paymentMethod: PaymentMethod;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  appointmentDatetime: string;
}

/** D3: free appointment times for a car between now and the end of the 72-hour reservation. */
export async function freeSlots(carId: number): Promise<string[]> {
  const [cars] = await pool.execute<RowDataPacket[]>("SELECT status FROM cars WHERE car_id = ?", [carId]);
  if (cars[0]?.["status"] !== "Available") throw new HttpError(404, "Car not found or not available");
  const now = new Date();
  const until = new Date(now.getTime() + RESERVATION_HOURS * 60 * 60 * 1000);
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT DATE_FORMAT(appointment_datetime, '%Y-%m-%d %H:%i:%s') AS slot FROM appointments
      WHERE car_id = ? AND status IN ('Pending', 'Confirmed') AND appointment_datetime BETWEEN ? AND ?`,
    [carId, toSqlDatetime(now), toSqlDatetime(until)],
  );
  const taken = new Set(rows.map((r) => String(r["slot"])));
  return businessSlots(now, until).map(toSqlDatetime).filter((slot) => !taken.has(slot));
}

/** Reserves the car for 72 hours and creates the appointment, the trade, its breakdown and paperwork. */
export async function requestPurchase(input: PurchaseRequestInput) {
  if ((await countActiveTrades(input.clientEmail)) >= MAX_ACTIVE_TRADES_PER_CLIENT) throw new HttpError(409, TOO_MANY_TRADES);

  const { token, hash } = createManageToken();
  let result;
  try {
    result = await withTransaction(async (conn) => {
      // The price is always calculated here (404 if the car is not Available, 422 without a base price).
      const breakdown = await quoteCar(input.carId, input.paymentMethod, conn);

      const [inside] = await conn.execute<RowDataPacket[]>(
        `SELECT (? > NOW() AND ? <= NOW() + INTERVAL ${RESERVATION_HOURS} HOUR) AS inside`,
        [input.appointmentDatetime, input.appointmentDatetime],
      );
      if (Number(inside[0]?.["inside"]) !== 1) {
        throw new HttpError(422, `The appointment must be within the next ${RESERVATION_HOURS} hours, while the car stays reserved for you.`);
      }
      // ONE conditional update: if another customer got the car first, 0 rows change.
      // It also locks the car's row, so requests for the same car go one at a time from here.
      const [reserved] = await conn.execute<ResultSetHeader>(
        "UPDATE cars SET status = 'Reserved' WHERE car_id = ? AND status = 'Available'",
        [input.carId],
      );
      if (reserved.affectedRows !== 1) throw new HttpError(409, CAR_TAKEN);

      // Same rules as the appointment flow: the customer, or the car, already has an active appointment then.
      const [taken] = await conn.execute<RowDataPacket[]>(
        `SELECT appointment_id FROM appointments
          WHERE appointment_datetime = ? AND status IN ('Pending', 'Confirmed')
            AND (LOWER(client_email) = LOWER(?) OR car_id = ?)
          LIMIT 1`,
        [input.appointmentDatetime, input.clientEmail, input.carId],
      );
      if (taken.length > 0) throw new HttpError(409, SLOT_TAKEN);

      const employee = await pickEmployee(conn);
      const [appointment] = await conn.execute<ResultSetHeader>(
        `INSERT INTO appointments
           (client_name, client_phone, client_email, manage_token_hash, car_id, employee_id, appointment_type, appointment_datetime)
         VALUES (?, ?, ?, ?, ?, ?, 'Purchase', ?)`,
        [input.clientName, input.clientPhone, input.clientEmail, hash, input.carId, employee.staffId, input.appointmentDatetime],
      );
      const appointmentId = appointment.insertId;
      const tradeId = await insertTrade(
        conn,
        {
          appointmentId,
          employeeId: employee.staffId,
          carId: input.carId,
          tradeType: "Purchase",
          paymentMethod: input.paymentMethod,
          price: breakdown.finalPrice,
          estimatedPrice: null,
          listingPrice: null, // D8: the car's sale_price
          reserve72Hours: true,
        },
        REQUIRED_DOCUMENTS.Purchase,
      );
      await saveBreakdown(conn, tradeId, breakdown);
      await notifyStaff(conn, employee.staffId, `New purchase request ${tradeId}: car ${input.carId}, appointment on ${input.appointmentDatetime}`);

      const details = await findTradeDetails(tradeId, conn);
      if (!details) throw new Error(`Trade ${tradeId} was not found after inserting it`);
      return {
        tradeId,
        appointmentId,
        status: details.status,
        reservedUntil: details.reservedUntil ?? "",
        appointmentDatetime: details.appointment.appointmentDatetime,
        paymentMethod: input.paymentMethod,
        car: { carId: details.car.carId, brand: details.car.brand, model: details.car.model, year: details.car.year },
        breakdown,
        documents: REQUIRED_DOCUMENTS.Purchase,
        employee,
      };
    });
  } catch (error) {
    // Second barriers: the customer's appointment times, and the UNIQUE key of active trades per car.
    if (isDuplicateEntry(error, "uq_appointments_client_email_datetime")) throw new HttpError(409, SLOT_TAKEN);
    if (isDuplicateEntry(error)) throw new HttpError(409, CAR_TAKEN);
    throw error;
  }

  // Only after the commit: emails never undo or delay the request.
  const { employee, ...response } = result;
  const carName = `${response.car.brand} ${response.car.model} ${response.car.year}`;
  sendMail({
    to: input.clientEmail,
    subject: `Your purchase request for the ${carName}`,
    text: [
      `Hello ${input.clientName},`,
      "",
      `We reserved the ${carName} for you until ${response.reservedUntil}.`,
      `Final price: $${response.breakdown.finalPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })} MXN (${input.paymentMethod}).`,
      `Your appointment: ${response.appointmentDatetime}.`,
      `Please bring: ${response.documents.join(", ")}.`,
      "",
      `See or cancel your request: ${manageLink(response.appointmentId, token)}`,
      "",
      "CarWeb",
    ].join("\n"),
  });
  sendMail({
    to: employee.email,
    subject: `New purchase request ${response.tradeId}`,
    text: `Hello ${employee.name},\n\nYou are responsible for purchase request ${response.tradeId} (car ${response.car.carId}). Appointment: ${response.appointmentDatetime}.\n\nCarWeb`,
  });
  logEvent("trade.purchase_requested", {
    appointmentId: response.appointmentId,
    tradeId: response.tradeId,
    carId: response.car.carId,
    price: response.breakdown.finalPrice,
  });
  return { ...response, manageToken: token };
}
