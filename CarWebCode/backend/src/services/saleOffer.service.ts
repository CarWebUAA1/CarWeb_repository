import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { HttpError } from "../errors/HttpError.js";
import type { CarOffer } from "../models/car.model.js";
import { MIN_SALE_PRICE, REQUIRED_DOCUMENTS } from "../models/trade.model.js";
import { logEvent, sendMail } from "../utils/logger.js";
import { hashManageToken, manageLink } from "../utils/manageToken.js";
import { checkPhoto, deletePhotos, savePhotos, type Photo } from "../utils/photo.util.js";
import { isDuplicateEntry, num, sqlDate, withTransaction } from "../utils/transaction.js";
import { estimateOffer, saveBreakdown } from "./pricing.service.js";
import {
  countActiveTrades,
  findStaff,
  insertTrade,
  MAX_ACTIVE_TRADES_PER_CLIENT,
  NO_EMPLOYEES,
  notifyStaff,
  pickEmployee,
  TOO_MANY_TRADES,
} from "./trade.service.js";

// US-10 Offer my car for sale: the estimate (step 1), the sale request (step 2) and the listing price.

const ESTIMATE_LABEL = "Estimated – subject to inspection";
const MIN_PHOTOS = 3;
const MAX_PHOTOS = 10;
const MAX_ABOVE_ESTIMATE = 1.1; // the customer can ask up to 10 % above the estimate
const PRICE_COOLDOWN_HOURS = 24; // the listing price can change once every 24 hours

export interface SaleOfferInput {
  car: CarOffer & { vin: string; plates: string | null };
  appointmentId: number;
  token: string;
  photos: unknown[];
}

/** Step 1: estimate with its breakdown. Nothing is saved and no photos are needed. */
export async function estimateSale(car: CarOffer) {
  const breakdown = await estimateOffer(car);
  if (breakdown.finalPrice < MIN_SALE_PRICE) {
    throw new HttpError(422, `The estimate is below the minimum price we buy online (${MIN_SALE_PRICE}), please schedule a sale evaluation.`);
  }
  return { estimatedPrice: breakdown.finalPrice, label: ESTIMATE_LABEL, breakdown };
}

function checkPhotos(photos: unknown[]): Photo[] {
  if (photos.length < MIN_PHOTOS || photos.length > MAX_PHOTOS) {
    throw new HttpError(400, `Send between ${MIN_PHOTOS} and ${MAX_PHOTOS} photos.`);
  }
  const checked = photos.map(checkPhoto);
  if (checked.includes("too-large")) throw new HttpError(413, "Every photo must be 5 MB or less.");
  if (checked.includes("invalid")) throw new HttpError(400, "Every photo must be a real JPG or PNG image.");
  return checked as Photo[];
}

/** Step 2 (the customer accepted the estimate): creates the car, the Sale trade and its paperwork. */
export async function createSaleOffer(input: SaleOfferInput) {
  const photos = checkPhotos(input.photos);
  // Calculated again here: a price sent by the browser is never trusted.
  const estimate = await estimateSale(input.car);
  const price = estimate.estimatedPrice;

  let saved: string[] = [];
  try {
    const { tradeId, carId, appointment, employee } = await withTransaction(async (conn) => {
      const [rows] = await conn.execute<RowDataPacket[]>(
        `SELECT client_name, client_email, employee_id, appointment_type, status, car_id,
                ${sqlDate("appointment_datetime", "appointment_datetime")}
           FROM appointments WHERE appointment_id = ? AND manage_token_hash = ? FOR UPDATE`,
        [input.appointmentId, hashManageToken(input.token)],
      );
      const appointment = rows[0];
      // Wrong id or wrong token: the same answer, so nobody can guess other appointments.
      if (!appointment) throw new HttpError(404, "Appointment not found");
      if (appointment["appointment_type"] !== "Sale evaluation" || !["Pending", "Confirmed"].includes(appointment["status"])) {
        throw new HttpError(409, "Only a pending or confirmed sale evaluation appointment can receive a car offer.");
      }
      if (appointment["car_id"] !== null) throw new HttpError(409, "This appointment already has a car offer.");
      if ((await countActiveTrades(appointment["client_email"], conn)) >= MAX_ACTIVE_TRADES_PER_CLIENT) throw new HttpError(409, TOO_MANY_TRADES);

      // The employee of the appointment; if there is none, the one with the fewest active trades (D2).
      const employeeId = num(appointment["employee_id"]);
      const employee = employeeId ? await findStaff(conn, employeeId) : await pickEmployee(conn);
      if (!employee) throw new HttpError(503, NO_EMPLOYEES);

      // The customer's car enters as "Pending evaluation" and out of stock, without prices:
      // the catalog never shows it.
      saved = await savePhotos(photos);
      const c = input.car;
      const [car] = await conn.execute<ResultSetHeader>(
        `INSERT INTO cars (vin, plates, brand, model, year, version, mileage, fuel_type, transmission, color,
                           status, test_drive_authorized, photos, inventory_status, base_price, sale_price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending evaluation', FALSE, ?, 'Out of stock', NULL, NULL)`,
        [c.vin, c.plates, c.brand, c.model, c.year, c.version, c.mileage, c.fuelType, c.transmission, c.color, JSON.stringify(saved)],
      );
      await conn.execute("UPDATE appointments SET car_id = ? WHERE appointment_id = ?", [car.insertId, input.appointmentId]);

      const tradeId = await insertTrade(
        conn,
        {
          appointmentId: input.appointmentId,
          employeeId: employee.staffId,
          carId: car.insertId,
          tradeType: "Sale",
          paymentMethod: null,
          price: null, // D8: set after the inspection (flow 5)
          estimatedPrice: price,
          listingPrice: price, // the customer may raise it later (up to +10 %)
          reserve72Hours: false,
        },
        REQUIRED_DOCUMENTS.Sale,
      );
      await saveBreakdown(conn, tradeId, estimate.breakdown);
      await notifyStaff(conn, employee.staffId, `New sale offer ${tradeId}: ${c.brand} ${c.model} ${c.year}, estimated ${price}`);
      await conn.execute(
        "INSERT INTO trade_logs (client_email, trade_id, action, estimated_price) VALUES (?, ?, 'Sale offer created', ?)",
        [appointment["client_email"], tradeId, price],
      );
      return { tradeId, carId: car.insertId, appointment, employee };
    });

    const carName = `${input.car.brand} ${input.car.model} ${input.car.year}`;
    sendMail({
      to: appointment["client_email"],
      subject: `Your offer for the ${carName}`,
      text: [
        `Hello ${appointment["client_name"]},`,
        "",
        `We received your ${carName}. ${ESTIMATE_LABEL}: $${price.toLocaleString("en-US", { minimumFractionDigits: 2 })} MXN.`,
        `Your sale evaluation: ${appointment["appointment_datetime"]}.`,
        `Please bring: ${REQUIRED_DOCUMENTS.Sale.join(", ")}.`,
        "",
        `See your request: ${manageLink(input.appointmentId, input.token)}`,
        "",
        "CarWeb",
      ].join("\n"),
    });
    sendMail({
      to: employee.email,
      subject: `New sale offer ${tradeId}`,
      text: `Hello ${employee.name},\n\nYou are responsible for sale offer ${tradeId} (${carName}). Evaluation: ${appointment["appointment_datetime"]}.\n\nCarWeb`,
    });
    logEvent("trade.sale_offered", { appointmentId: input.appointmentId, tradeId, carId, estimatedPrice: price });

    return { message: "Sale request has been created", tradeId, carId, status: "In progress", ...estimate, documents: REQUIRED_DOCUMENTS.Sale };
  } catch (error) {
    // Nothing was saved in the database, so the photos go too.
    await deletePhotos(saved);
    if (isDuplicateEntry(error, "vin")) throw new HttpError(409, "A car with this VIN is already registered.");
    if (isDuplicateEntry(error)) throw new HttpError(409, "This request was already created.");
    throw error;
  }
}

/** The customer changes the price they ask: up to 10 % above the estimate, once every 24 hours. */
export function updateListingPrice(tradeId: number, token: string, listingPrice: number) {
  return withTransaction(async (conn) => {
    // in_cooldown uses the database clock, the same one that saved last_price_edit.
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT t.trade_type, t.status, t.is_active, t.estimated_price, t.listing_price, t.employee_id, a.client_email,
              t.last_price_edit > NOW() - INTERVAL ? HOUR AS in_cooldown
         FROM trades t JOIN appointments a ON a.appointment_id = t.appointment_id
        WHERE t.trade_id = ? AND a.manage_token_hash = ? FOR UPDATE`,
      [PRICE_COOLDOWN_HOURS, tradeId, hashManageToken(token)],
    );
    const trade = rows[0];
    if (!trade) throw new HttpError(404, "sale request has not been found");
    if (trade["trade_type"] !== "Sale" || trade["status"] !== "In progress" || !trade["is_active"]) {
      throw new HttpError(409, "the listing price can only be changed while the sale request is in progress");
    }
    if (trade["in_cooldown"]) throw new HttpError(409, `the listing price can only be changed once every ${PRICE_COOLDOWN_HOURS} hours`);

    const estimate = Number(trade["estimated_price"]);
    const maxPrice = Math.round(estimate * MAX_ABOVE_ESTIMATE * 100) / 100;
    if (listingPrice > maxPrice) throw new HttpError(400, `listingPrice can be at most 10% above the estimate (${maxPrice})`);

    const previousPrice = num(trade["listing_price"]);
    await conn.execute("UPDATE trades SET listing_price = ?, last_price_edit = NOW() WHERE trade_id = ?", [listingPrice, tradeId]);
    await notifyStaff(conn, trade["employee_id"], `Sale offer ${tradeId}: listing price changed from ${previousPrice} to ${listingPrice}`);
    await conn.execute(
      `INSERT INTO trade_logs (client_email, trade_id, action, estimated_price, previous_price, new_price)
       VALUES (?, ?, 'Listing price changed', ?, ?, ?)`,
      [trade["client_email"], tradeId, estimate, previousPrice, listingPrice],
    );
    return { message: "listing price has been updated", tradeId, previousPrice, listingPrice };
  });
}
