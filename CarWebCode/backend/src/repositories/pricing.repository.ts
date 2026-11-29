import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import type { PaymentMethod, PriceBreakdown, TireCondition, TradeType } from "../services/pricing.engine.js";

export interface CarForQuote {
  carId: number;
  status: string;
  brand: string;
  model: string;
  year: number;
  mileage: number;
  tireCondition: TireCondition | null;
  basePrice: number | null;
  salePrice: number | null;
}

export interface TradeForRecalc {
  tradeId: number;
  tradeType: TradeType;
  paymentMethod: PaymentMethod | null;
  year: number;
  mileage: number;
  /** Base price saved in the trade's breakdown (for a sale it is the reference price of similar cars). */
  basePrice: number | null;
}

export interface StaffContact {
  staffId: number;
  name: string;
  email: string;
}

type Db = Pool | PoolConnection;

const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

export class PricingRepository {
  constructor(private readonly db: Pool) {}

  async findCarForQuote(carId: number, db: Db = this.db): Promise<CarForQuote | null> {
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT car_id, status, brand, model, year, mileage, tire_condition, base_price, sale_price
         FROM cars WHERE car_id = ?`,
      [carId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      carId: row["car_id"],
      status: row["status"],
      brand: row["brand"],
      model: row["model"],
      year: Number(row["year"]),
      mileage: Number(row["mileage"]),
      tireCondition: row["tire_condition"] ?? null,
      basePrice: num(row["base_price"]),
      salePrice: num(row["sale_price"]),
    };
  }

  /** D5: average base price of the dealership's cars of the same brand, model and year. */
  async referenceBasePrice(brand: string, model: string, year: number): Promise<number | null> {
    const [rows] = await this.db.execute<RowDataPacket[]>(
      `SELECT ROUND(AVG(base_price), 2) AS reference_price
         FROM cars
        WHERE brand = ? AND model = ? AND year = ? AND base_price IS NOT NULL`,
      [brand.trim(), model.trim(), year],
    );
    return num(rows[0]?.["reference_price"]);
  }

  async managers(): Promise<StaffContact[]> {
    const [rows] = await this.db.execute<RowDataPacket[]>(
      "SELECT staff_id, name, email FROM staff WHERE role = 'Manager' ORDER BY staff_id",
    );
    return rows.map((r) => ({ staffId: r["staff_id"], name: r["name"], email: r["email"] }));
  }

  async notifyStaff(staffIds: number[], message: string): Promise<void> {
    for (const staffId of staffIds) {
      await this.db.execute("INSERT INTO notifications (staff_id, message) VALUES (?, ?)", [staffId, message.slice(0, 255)]);
    }
  }

  async findTradeForRecalc(tradeId: number, db: Db = this.db): Promise<TradeForRecalc | null> {
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT t.trade_id, t.trade_type, t.payment_method, c.year, c.mileage, pb.base_price
         FROM trades t
         JOIN cars c ON c.car_id = t.car_id
         LEFT JOIN price_breakdowns pb ON pb.trade_id = t.trade_id
        WHERE t.trade_id = ?
        FOR UPDATE`,
      [tradeId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      tradeId: row["trade_id"],
      tradeType: row["trade_type"],
      paymentMethod: row["payment_method"] ?? null,
      year: Number(row["year"]),
      mileage: Number(row["mileage"]),
      basePrice: num(row["base_price"]),
    };
  }

  /** One breakdown per trade: inserts it, or replaces the existing one. */
  async saveBreakdown(conn: PoolConnection, tradeId: number, b: PriceBreakdown): Promise<void> {
    await conn.execute(
      `INSERT INTO price_breakdowns
         (trade_id, base_price, mileage_adjustment, damage_adjustment, charges, discounts, final_price)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         base_price = VALUES(base_price),
         mileage_adjustment = VALUES(mileage_adjustment),
         damage_adjustment = VALUES(damage_adjustment),
         charges = VALUES(charges),
         discounts = VALUES(discounts),
         final_price = VALUES(final_price)`,
      [tradeId, b.basePrice, b.mileageAdjustment, b.damageAdjustment, b.totalCharges, b.totalDiscounts, b.finalPrice],
    );
  }

  async updateTradePrice(conn: PoolConnection, tradeId: number, price: number): Promise<void> {
    await conn.execute("UPDATE trades SET price = ? WHERE trade_id = ?", [price, tradeId]);
  }
}
