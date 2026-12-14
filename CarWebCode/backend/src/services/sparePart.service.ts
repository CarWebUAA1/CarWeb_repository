import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { HttpError } from "../errors/HttpError.js";
import type { NewSparePart, NewStockMovement, SparePart } from "../models/sparePart.model.js";
import { withTransaction } from "../utils/transaction.js";
import { escapeLike, paginate } from "./car.service.js";

const COLUMNS = "part_id, car_id, brand, model, status, price, inventory_status";

const toSparePart = (row: RowDataPacket): SparePart => ({
  id: row["part_id"],
  carId: row["car_id"],
  brand: row["brand"],
  model: row["model"],
  status: row["status"],
  price: Number(row["price"]),
  inventoryStatus: row["inventory_status"],
});

export function listSpareParts(page: number, search?: string) {
  const where = search ? "WHERE brand LIKE ? OR model LIKE ?" : "";
  const params = search ? [`%${escapeLike(search)}%`, `%${escapeLike(search)}%`] : [];
  return paginate(
    `SELECT ${COLUMNS} FROM spare_parts ${where} ORDER BY created_at DESC, part_id DESC`,
    `SELECT COUNT(*) AS total FROM spare_parts ${where}`,
    params,
    page,
    toSparePart,
  );
}

export async function getSparePart(id: number): Promise<SparePart> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM spare_parts WHERE part_id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, "Spare part not found");
  return toSparePart(rows[0]);
}

export async function createSparePart(data: NewSparePart): Promise<SparePart> {
  if (data.carId !== null) {
    const [cars] = await pool.query<RowDataPacket[]>("SELECT car_id FROM cars WHERE car_id = ?", [data.carId]);
    if (cars.length === 0) throw new HttpError(404, "Car not found");
  }
  const [result] = await pool.execute<ResultSetHeader>(
    "INSERT INTO spare_parts (car_id, brand, model, price) VALUES (?, ?, ?, ?)",
    [data.carId, data.brand, data.model, data.price],
  );
  return { id: result.insertId, ...data, status: "Available", inventoryStatus: "In stock" };
}

/** An "In" needs the part out of stock, an "Out" needs it in stock; both change it. */
export function createStockMovement(sparePartId: number, staffId: number, staffRole: "Employee" | "Manager", data: NewStockMovement) {
  return withTransaction(async (conn) => {
    const [parts] = await conn.query<RowDataPacket[]>("SELECT inventory_status FROM spare_parts WHERE part_id = ? FOR UPDATE", [sparePartId]);
    const part = parts[0];
    if (!part) throw new HttpError(404, "Spare part not found");
    if (part["inventory_status"] !== (data.movementType === "In" ? "Out of stock" : "In stock")) {
      throw new HttpError(409, "The spare part stock already has this status");
    }
    const [result] = await conn.execute<ResultSetHeader>(
      `INSERT INTO stock_movements (car_id, spare_part_id, manager_id, manager_role, movement_type, reason)
       VALUES (NULL, ?, ?, ?, ?, ?)`,
      [sparePartId, staffId, staffRole, data.movementType, data.reason],
    );
    await conn.execute("UPDATE spare_parts SET inventory_status = ? WHERE part_id = ?", [
      data.movementType === "In" ? "In stock" : "Out of stock",
      sparePartId,
    ]);
    return { id: result.insertId, sparePartId, ...data, movementDate: new Date().toISOString() };
  });
}
