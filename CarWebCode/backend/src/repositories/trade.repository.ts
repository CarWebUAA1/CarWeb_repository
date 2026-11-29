import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { PaymentMethod, TradeType } from "../services/pricing.engine.js";

type Db = Pool | PoolConnection;

export type DocumentType = "Official ID" | "Proof of address" | "Invoice or title" | "Registration card" | "No-debt proof";

/** D6: documents the customer must bring, by type of trade. */
export const REQUIRED_DOCUMENTS: Record<TradeType, DocumentType[]> = {
  Purchase: ["Official ID", "Proof of address"],
  Sale: ["Official ID", "Proof of address", "Invoice or title", "Registration card", "No-debt proof"],
};

export interface StaffMember {
  staffId: number;
  name: string;
  email: string;
}

export interface NewAppointment {
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  manageTokenHash: string;
  carId: number | null;
  employeeId: number;
  appointmentType: "Purchase" | "Sale evaluation";
  appointmentDatetime: string;
}

export interface NewTrade {
  appointmentId: number;
  employeeId: number;
  carId: number;
  tradeType: TradeType;
  paymentMethod: PaymentMethod | null;
  price: number | null;
  estimatedPrice: number | null;
  /** NULL takes the car's sale_price (D8: a purchase lists the car at its catalog price). */
  listingPrice: number | null;
  /** Purchases reserve the car for 72 hours from the moment the trade is created. */
  reserve72Hours: boolean;
}

/** A trade with everything the customer or the staff can see about it. */
export interface TradeDetails {
  tradeId: number;
  tradeType: TradeType;
  status: string;
  isActive: boolean;
  paymentMethod: PaymentMethod | null;
  price: number | null;
  estimatedPrice: number | null;
  listingPrice: number | null;
  tradeDate: string;
  reservedUntil: string | null;
  employeeId: number;
  employeeName: string;
  employeeEmail: string;
  // Flow 6 (staff only): closing the trade.
  paymentReference: string | null;
  priceOverride: boolean;
  managerComments: string | null;
  rejectionReason: string | null;
  cancelReason: string | null;
  registeredAt: string | null;
  decidedAt: string | null;
  managerId: number | null;
  car: {
    carId: number;
    vin: string;
    plates: string | null;
    brand: string;
    model: string;
    year: number;
    mileage: number;
    color: string;
    status: string;
    inventoryStatus: string;
    photos: string[];
  };
  appointment: {
    appointmentId: number;
    appointmentType: string;
    appointmentDatetime: string;
    status: string;
    clientName: string;
    clientPhone: string;
    clientEmail: string;
  };
  breakdown: {
    basePrice: number;
    mileageAdjustment: number;
    damageAdjustment: number;
    charges: number;
    discounts: number;
    finalPrice: number;
  } | null;
  documents: { documentType: DocumentType; status: string }[];
}

/** An expired reservation the 72-hour job released (for the emails and the log). */
export interface ReleasedReservation {
  tradeId: number;
  appointmentId: number;
  carId: number | null;
  sparePartId: number | null;
  price: number | null;
  clientEmail: string;
  employeeEmail: string;
}

const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

function parsePhotos(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

const DETAILS_SQL = `
  SELECT t.trade_id, t.trade_type, t.status, t.is_active, t.payment_method, t.price, t.estimated_price,
         t.listing_price, t.employee_id, t.manager_id, t.payment_reference, t.price_override,
         t.manager_comments, t.rejection_reason, t.cancel_reason,
         DATE_FORMAT(t.trade_date, '%Y-%m-%d %H:%i:%s') AS trade_date,
         DATE_FORMAT(t.reserved_until, '%Y-%m-%d %H:%i:%s') AS reserved_until,
         DATE_FORMAT(t.registered_at, '%Y-%m-%d %H:%i:%s') AS registered_at,
         DATE_FORMAT(t.decided_at, '%Y-%m-%d %H:%i:%s') AS decided_at,
         s.name AS employee_name, s.email AS employee_email,
         c.car_id, c.vin, c.plates, c.brand, c.model, c.year, c.mileage, c.color,
         c.status AS car_status, c.inventory_status, c.photos,
         a.appointment_id, a.appointment_type, a.status AS appointment_status,
         DATE_FORMAT(a.appointment_datetime, '%Y-%m-%d %H:%i:%s') AS appointment_datetime,
         a.client_name, a.client_phone, a.client_email,
         pb.base_price, pb.mileage_adjustment, pb.damage_adjustment, pb.charges, pb.discounts, pb.final_price
    FROM trades t
    JOIN appointments a ON a.appointment_id = t.appointment_id
    JOIN staff s ON s.staff_id = t.employee_id
    JOIN cars c ON c.car_id = t.car_id
    LEFT JOIN price_breakdowns pb ON pb.trade_id = t.trade_id`;

export interface LinkedTradeCancelled {
  tradeId: number;
  tradeType: TradeType;
  carId: number | null;
  /** True when a reserved car went back to the catalog. */
  carReleased: boolean;
}

/**
 * D9: when an appointment is cancelled or rejected, the active trade created from it is
 * cancelled too, inside the SAME transaction; a reserved car goes back to the catalog.
 * Used by the customer's cancellation, the staff's decision and the request cancellation.
 */
export async function cancelLinkedTrade(conn: PoolConnection, appointmentId: number): Promise<LinkedTradeCancelled | null> {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT trade_id, trade_type, car_id FROM trades
      WHERE appointment_id = ? AND is_active = TRUE AND status = 'In progress'
      FOR UPDATE`,
    [appointmentId],
  );
  const row = rows[0];
  if (!row) return null;

  const tradeId = Number(row["trade_id"]);
  const carId = num(row["car_id"]);
  await conn.execute("UPDATE trades SET status = 'Cancelled', is_active = FALSE WHERE trade_id = ?", [tradeId]);
  let carReleased = false;
  if (row["trade_type"] === "Purchase" && carId !== null) {
    const [result] = await conn.execute<ResultSetHeader>(
      "UPDATE cars SET status = 'Available' WHERE car_id = ? AND status = 'Reserved'",
      [carId],
    );
    carReleased = result.affectedRows === 1;
  }
  return { tradeId, tradeType: row["trade_type"], carId, carReleased };
}

export interface TradeRepository {
  /** Releases purchase reservations past their 72-hour limit. Returns what was released. */
  releaseExpiredReservations(): Promise<ReleasedReservation[]>;
}

export class MySqlTradeRepository implements TradeRepository {
  constructor(private readonly db: Pool) {}

  // ---------------------------------------------------------------- reads

  /** D7: active trades of a customer, by email (ignoring case). */
  async countActiveTradesByEmail(email: string, db: Db = this.db): Promise<number> {
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS total
         FROM trades t
         JOIN appointments a ON a.appointment_id = t.appointment_id
        WHERE t.is_active = TRUE AND LOWER(a.client_email) = LOWER(?)`,
      [email.trim()],
    );
    return Number(rows[0]?.["total"] ?? 0);
  }

  /** Appointment times already taken for a car (Pending or Confirmed) between two datetimes. */
  async takenCarSlots(carId: number, from: string, to: string): Promise<string[]> {
    const [rows] = await this.db.execute<RowDataPacket[]>(
      `SELECT DATE_FORMAT(appointment_datetime, '%Y-%m-%d %H:%i:%s') AS slot
         FROM appointments
        WHERE car_id = ? AND status IN ('Pending', 'Confirmed') AND appointment_datetime BETWEEN ? AND ?`,
      [carId, from, to],
    );
    return rows.map((r) => String(r["slot"]));
  }

  async carStatus(carId: number, db: Db = this.db): Promise<string | null> {
    const [rows] = await db.execute<RowDataPacket[]>("SELECT status FROM cars WHERE car_id = ?", [carId]);
    return rows[0] ? String(rows[0]["status"]) : null;
  }

  /** Database clock, the same one that sets trades.trade_date and reserved_until. */
  async now(db: Db = this.db): Promise<string> {
    const [rows] = await db.query<RowDataPacket[]>("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS now");
    return String(rows[0]?.["now"]);
  }

  async findTradeDetails(tradeId: number, db: Db = this.db): Promise<TradeDetails | null> {
    const [rows] = await db.execute<RowDataPacket[]>(`${DETAILS_SQL} WHERE t.trade_id = ?`, [tradeId]);
    return rows[0] ? this.toDetails(rows[0], await this.documents(tradeId, db)) : null;
  }

  /** The latest trade created from an appointment, if the token is the appointment's. */
  async findTradeByAppointment(appointmentId: number, tokenHash: string, db: Db = this.db): Promise<TradeDetails | null> {
    const [rows] = await db.execute<RowDataPacket[]>(
      `${DETAILS_SQL} WHERE t.appointment_id = ? AND a.manage_token_hash = ? ORDER BY t.trade_id DESC LIMIT 1`,
      [appointmentId, tokenHash],
    );
    const row = rows[0];
    return row ? this.toDetails(row, await this.documents(Number(row["trade_id"]), db)) : null;
  }

  private async documents(tradeId: number, db: Db): Promise<TradeDetails["documents"]> {
    const [rows] = await db.execute<RowDataPacket[]>(
      "SELECT document_type, status FROM documents WHERE trade_id = ? ORDER BY document_id",
      [tradeId],
    );
    return rows.map((r) => ({ documentType: r["document_type"], status: r["status"] }));
  }

  private toDetails(row: RowDataPacket, documents: TradeDetails["documents"]): TradeDetails {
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
      documents,
    };
  }

  // --------------------------------------------- writes (caller's transaction)

  /**
   * Reserves an Available car with ONE conditional update (never "read, then write"):
   * if two customers try at once, only one changes the row. Returns false if it was not Available.
   */
  async reserveCar(conn: PoolConnection, carId: number): Promise<boolean> {
    const [result] = await conn.execute<ResultSetHeader>(
      "UPDATE cars SET status = 'Reserved' WHERE car_id = ? AND status = 'Available'",
      [carId],
    );
    return result.affectedRows === 1;
  }

  /** Gives a Reserved car back to the catalog (no-op if it is in another status). */
  async releaseCar(conn: PoolConnection, carId: number): Promise<void> {
    await conn.execute("UPDATE cars SET status = 'Available' WHERE car_id = ? AND status = 'Reserved'", [carId]);
  }

  /** True when `datetime` is in the future and no later than 72 hours from now (database clock). */
  async isWithin72Hours(conn: PoolConnection, datetime: string): Promise<boolean> {
    const [rows] = await conn.execute<RowDataPacket[]>(
      "SELECT (? > NOW() AND ? <= NOW() + INTERVAL 72 HOUR) AS inside",
      [datetime, datetime],
    );
    return Number(rows[0]?.["inside"]) === 1;
  }

  /**
   * Same rules as the appointment flow: the customer, or the car, already has an active
   * appointment then. A plain read on purpose: a locking read here would lock index gaps and
   * two requests for different cars could deadlock when inserting their appointments. The car
   * row is already locked by reserveCar, and the UNIQUE (client_email, appointment_datetime)
   * catches the rest.
   */
  async isSlotTaken(conn: PoolConnection, email: string, carId: number | null, datetime: string): Promise<boolean> {
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT appointment_id FROM appointments
        WHERE appointment_datetime = ? AND status IN ('Pending', 'Confirmed')
          AND (LOWER(client_email) = LOWER(?) OR (? IS NOT NULL AND car_id = ?))
        LIMIT 1`,
      [datetime, email.trim(), carId, carId],
    );
    return rows.length > 0;
  }

  /** D2: the Employee with the fewest active trades; on a tie, the lowest staff_id. */
  async pickEmployee(conn: PoolConnection): Promise<StaffMember | null> {
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT s.staff_id, s.name, s.email
         FROM staff s
         LEFT JOIN trades t ON t.employee_id = s.staff_id AND t.is_active = TRUE
        WHERE s.role = 'Employee'
        GROUP BY s.staff_id, s.name, s.email
        ORDER BY COUNT(t.trade_id), s.staff_id
        LIMIT 1`,
    );
    const row = rows[0];
    return row ? { staffId: row["staff_id"], name: row["name"], email: row["email"] } : null;
  }

  async insertAppointment(conn: PoolConnection, a: NewAppointment): Promise<number> {
    const [result] = await conn.execute<ResultSetHeader>(
      `INSERT INTO appointments
         (client_name, client_phone, client_email, manage_token_hash, car_id, employee_id, appointment_type, appointment_datetime)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.clientName, a.clientPhone, a.clientEmail, a.manageTokenHash, a.carId, a.employeeId, a.appointmentType, a.appointmentDatetime],
    );
    return result.insertId;
  }

  async insertTrade(conn: PoolConnection, t: NewTrade): Promise<number> {
    // trade_date and reserved_until come from the same NOW(), so the CHECK
    // "reserved_until <= trade_date + 72 h" always holds.
    const [result] = await conn.execute<ResultSetHeader>(
      `INSERT INTO trades
         (appointment_id, employee_id, car_id, trade_type, payment_method, status,
          price, estimated_price, listing_price, trade_date, reserved_until)
       VALUES (?, ?, ?, ?, ?, 'In progress', ?, ?,
               COALESCE(?, (SELECT sale_price FROM cars WHERE car_id = ?)),
               NOW(), IF(?, NOW() + INTERVAL 72 HOUR, NULL))`,
      [
        t.appointmentId, t.employeeId, t.carId, t.tradeType, t.paymentMethod, t.price, t.estimatedPrice,
        t.listingPrice, t.carId, t.reserve72Hours,
      ],
    );
    return result.insertId;
  }

  async insertDocuments(conn: PoolConnection, tradeId: number, types: DocumentType[]): Promise<void> {
    for (const type of types) {
      await conn.execute("INSERT INTO documents (trade_id, document_type, status) VALUES (?, ?, 'Pending')", [tradeId, type]);
    }
  }

  async notifyStaff(conn: Db, staffId: number, message: string): Promise<void> {
    await conn.execute("INSERT INTO notifications (staff_id, message) VALUES (?, ?)", [staffId, message.slice(0, 255)]);
  }

  /** Cancels an appointment that still takes a slot (Pending or Confirmed). */
  async cancelAppointment(conn: PoolConnection, appointmentId: number, reason: string): Promise<void> {
    await conn.execute(
      "UPDATE appointments SET status = 'Cancelled', cancel_reason = ? WHERE appointment_id = ? AND status IN ('Pending', 'Confirmed')",
      [reason, appointmentId],
    );
  }

  async insertAppointmentLog(conn: PoolConnection, clientEmail: string, appointmentId: number, previousDatetime: string): Promise<void> {
    await conn.execute(
      "INSERT INTO appointment_logs (client_email, appointment_id, action, previous_datetime) VALUES (?, ?, 'Cancelled', ?)",
      [clientEmail, appointmentId, previousDatetime],
    );
  }

  // ------------------------------------------- sale offers (US-10, caller's transaction)

  /** The customer's "Sale evaluation" appointment, if the token is its own; locked. */
  async findSaleAppointment(
    conn: PoolConnection,
    appointmentId: number,
    tokenHash: string,
  ): Promise<{ clientName: string; clientEmail: string; employeeId: number | null; appointmentType: string; status: string; carId: number | null; appointmentDatetime: string } | null> {
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT client_name, client_email, employee_id, appointment_type, status, car_id,
              DATE_FORMAT(appointment_datetime, '%Y-%m-%d %H:%i:%s') AS appointment_datetime
         FROM appointments
        WHERE appointment_id = ? AND manage_token_hash = ?
        FOR UPDATE`,
      [appointmentId, tokenHash],
    );
    const row = rows[0];
    return row
      ? {
          clientName: row["client_name"],
          clientEmail: row["client_email"],
          employeeId: num(row["employee_id"]),
          appointmentType: row["appointment_type"],
          status: row["status"],
          carId: num(row["car_id"]),
          appointmentDatetime: row["appointment_datetime"],
        }
      : null;
  }

  async findStaff(conn: Db, staffId: number): Promise<StaffMember | null> {
    const [rows] = await conn.execute<RowDataPacket[]>("SELECT staff_id, name, email FROM staff WHERE staff_id = ?", [staffId]);
    const row = rows[0];
    return row ? { staffId: row["staff_id"], name: row["name"], email: row["email"] } : null;
  }

  /**
   * The customer's car enters as "Pending evaluation" and out of stock: it is still theirs.
   * Without base or sale price, so the catalog (status = 'Available') never shows it.
   */
  async insertOfferedCar(
    conn: PoolConnection,
    car: { vin: string; brand: string; model: string; year: number; version: string; mileage: number; fuelType: string; transmission: string; color: string; plates: string | null },
    photos: string[],
  ): Promise<number> {
    const [result] = await conn.execute<ResultSetHeader>(
      `INSERT INTO cars (vin, plates, brand, model, year, version, mileage, fuel_type, transmission, color,
                         status, test_drive_authorized, photos, inventory_status, base_price, sale_price)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending evaluation', FALSE, ?, 'Out of stock', NULL, NULL)`,
      [car.vin, car.plates, car.brand, car.model, car.year, car.version, car.mileage, car.fuelType, car.transmission, car.color, JSON.stringify(photos)],
    );
    return result.insertId;
  }

  async linkCarToAppointment(conn: PoolConnection, appointmentId: number, carId: number): Promise<void> {
    await conn.execute("UPDATE appointments SET car_id = ? WHERE appointment_id = ?", [carId, appointmentId]);
  }

  async insertSaleOfferLog(conn: PoolConnection, clientEmail: string, tradeId: number, estimatedPrice: number): Promise<void> {
    await conn.execute(
      "INSERT INTO trade_logs (client_email, trade_id, action, estimated_price) VALUES (?, ?, 'Sale offer created', ?)",
      [clientEmail, tradeId, estimatedPrice],
    );
  }

  // ------------------------------------------------------------ 72-hour job

  /**
   * D4: releases Purchase trades still "In progress" whose 72 hours are over, unless their
   * appointment was already attended (Completed): flow 5 takes care of those.
   * Each trade is released in its own transaction, so one failure does not block the rest,
   * and every update is conditional, so running it twice changes nothing the second time.
   */
  async releaseExpiredReservations(): Promise<ReleasedReservation[]> {
    const [candidates] = await this.db.query<RowDataPacket[]>(
      `SELECT t.trade_id
         FROM trades t
         JOIN appointments a ON a.appointment_id = t.appointment_id
        WHERE t.trade_type = 'Purchase'
          AND t.status = 'In progress'
          AND t.is_active = TRUE
          AND t.reserved_until IS NOT NULL
          AND t.reserved_until < NOW()
          AND a.status <> 'Completed'`,
    );

    const released: ReleasedReservation[] = [];
    for (const candidate of candidates) {
      const conn = await this.db.getConnection();
      try {
        await conn.beginTransaction();
        // Locks the row and checks again: another run (or the customer) may have changed it meanwhile.
        const [rows] = await conn.execute<RowDataPacket[]>(
          `SELECT t.trade_id, t.appointment_id, t.car_id, t.spare_part_id, t.price, a.client_email, s.email AS employee_email
             FROM trades t
             JOIN appointments a ON a.appointment_id = t.appointment_id
             JOIN staff s ON s.staff_id = t.employee_id
            WHERE t.trade_id = ? AND t.status = 'In progress' AND t.is_active = TRUE
              AND t.reserved_until < NOW() AND a.status <> 'Completed'
            FOR UPDATE`,
          [candidate["trade_id"]],
        );
        const row = rows[0];
        if (!row) {
          await conn.commit();
          continue;
        }

        const tradeId = Number(row["trade_id"]);
        const carId = num(row["car_id"]);
        const sparePartId = num(row["spare_part_id"]);
        await conn.execute("UPDATE trades SET status = 'Cancelled', is_active = FALSE WHERE trade_id = ?", [tradeId]);
        if (carId !== null) await this.releaseCar(conn, carId);
        if (sparePartId !== null) {
          await conn.execute("UPDATE spare_parts SET status = 'Available' WHERE part_id = ? AND status = 'Reserved'", [sparePartId]);
        }
        await this.cancelAppointment(conn, Number(row["appointment_id"]), "Reservation expired (72 h)");
        await conn.commit();

        released.push({
          tradeId,
          appointmentId: Number(row["appointment_id"]),
          carId,
          sparePartId,
          price: num(row["price"]),
          clientEmail: row["client_email"],
          employeeEmail: row["employee_email"],
        });
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
    }
    return released;
  }
}
