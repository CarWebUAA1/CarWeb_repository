import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { HttpError } from "../errors/HttpError.js";
import type { CarOffer, Condition } from "../models/car.model.js";
import type { PaymentMethod, PriceBreakdown, PriceInput } from "../models/trade.model.js";
import { logEvent, sendMail } from "../utils/logger.js";
import { num } from "../utils/transaction.js";
import { calculatePrice } from "./pricing.engine.js";
import { managers, notifyStaff } from "./trade.service.js";

// US-11 See the price breakdown. The math lives in pricing.engine (pure);
// this service reads what it needs from the database and saves the result.

const ALERT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const lastAlert = new Map<string, number>();

/**
 * When a price cannot be calculated, every Manager gets an email and a notification.
 * The same car (or the same brand, model and year) is reported at most once every 24 hours.
 */
async function notifyMissingPrice(car: { carId?: number; brand: string; model: string; year: number }): Promise<void> {
  const key = car.carId ? `car:${car.carId}` : `model:${car.brand.toLowerCase()}|${car.model.toLowerCase()}|${car.year}`;
  const last = lastAlert.get(key);
  if (last !== undefined && Date.now() - last < ALERT_COOLDOWN_MS) return;
  lastAlert.set(key, Date.now());

  const what = `${car.brand} ${car.model} ${car.year}${car.carId ? ` (car ${car.carId})` : ""}`;
  const reason = car.carId ? "it has no base price" : "there are no cars of the same brand, model and year with a base price";
  try {
    const list = await managers();
    for (const manager of list) {
      sendMail({
        to: manager.email,
        subject: `Price not available: ${what}`,
        text: `Hello ${manager.name},\n\nA customer could not see the price of the ${what} because ${reason}.\nPlease set a base price so the system can calculate it.\n\nCarWeb`,
      });
      await notifyStaff(pool, manager.staffId, `Price not available for ${what}: ${reason}`);
    }
    logEvent("price.missing_base_price", { carId: car.carId ?? null, year: car.year, managers: list.length });
  } catch (error) {
    // The customer already gets a 422; a failed alert must not turn it into a 500.
    logEvent("price.alert_failed", { carId: car.carId ?? null, error: String(error) });
  }
}

/** Calculates the price; on a 422 (no base price) the managers are told. */
async function priceOrAlert(input: Omit<PriceInput, "currentYear">, car: Parameters<typeof notifyMissingPrice>[0]): Promise<PriceBreakdown> {
  try {
    return calculatePrice({ ...input, currentYear: new Date().getFullYear() });
  } catch (error) {
    if (error instanceof HttpError && error.status === 422) await notifyMissingPrice(car);
    throw error;
  }
}

/** Price of an Available car of the catalog for a payment method. Nothing is saved. Pass `conn` inside a transaction. */
export async function quoteCar(carId: number, paymentMethod: PaymentMethod, conn?: PoolConnection): Promise<PriceBreakdown> {
  const [rows] = await (conn ?? pool).execute<RowDataPacket[]>(
    "SELECT status, brand, model, year, mileage, tire_condition, base_price FROM cars WHERE car_id = ?",
    [carId],
  );
  const car = rows[0];
  if (!car || car["status"] !== "Available") throw new HttpError(404, "Car not found or not available");
  return priceOrAlert(
    {
      tradeType: "Purchase",
      basePrice: num(car["base_price"]),
      year: Number(car["year"]),
      mileage: Number(car["mileage"]),
      tireCondition: (car["tire_condition"] ?? null) as Condition | null,
      damageAmount: 0,
      paymentMethod,
    },
    { carId, brand: car["brand"], model: car["model"], year: Number(car["year"]) },
  );
}

/** Estimate for a car a customer wants to sell (D5): the reference is the average base price of similar cars. */
export async function estimateOffer(car: CarOffer): Promise<PriceBreakdown> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT ROUND(AVG(base_price), 2) AS reference_price FROM cars WHERE brand = ? AND model = ? AND year = ? AND base_price IS NOT NULL",
    [car.brand, car.model, car.year],
  );
  return priceOrAlert(
    { tradeType: "Sale", basePrice: num(rows[0]?.["reference_price"]), year: car.year, mileage: car.mileage, tireCondition: null, damageAmount: 0, paymentMethod: null },
    car,
  );
}

/** One breakdown per trade: inserts it, or replaces the existing one. */
export async function saveBreakdown(conn: PoolConnection, tradeId: number, b: PriceBreakdown): Promise<void> {
  await conn.execute(
    `INSERT INTO price_breakdowns (trade_id, base_price, mileage_adjustment, damage_adjustment, charges, discounts, final_price)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE base_price = VALUES(base_price), mileage_adjustment = VALUES(mileage_adjustment),
       damage_adjustment = VALUES(damage_adjustment), charges = VALUES(charges), discounts = VALUES(discounts),
       final_price = VALUES(final_price)`,
    [tradeId, b.basePrice, b.mileageAdjustment, b.damageAdjustment, b.totalCharges, b.totalDiscounts, b.finalPrice],
  );
}
