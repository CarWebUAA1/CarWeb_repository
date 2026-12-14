import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { HttpError } from "../errors/HttpError.js";
import type { CarDetail, CarFilters, CarSummary, InventoryCar, Paginated } from "../models/car.model.js";
import { isDuplicateEntry, num, parsePhotos, sqlDate } from "../utils/transaction.js";

export const PAGE_SIZE = 20;

/** Escapes LIKE wildcards so a search for "50%" or "a_b" is taken literally. */
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

/** Runs a paginated SELECT: `sql` has no LIMIT, `countSql` counts the same rows. */
export async function paginate<T>(sql: string, countSql: string, params: unknown[], page: number, map: (row: RowDataPacket) => T): Promise<Paginated<T>> {
  const [rows] = await pool.query<RowDataPacket[]>(`${sql} LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]);
  const [count] = await pool.query<RowDataPacket[]>(countSql, params);
  const total = Number(count[0]?.["total"] ?? 0);
  return { data: rows.map(map), page, pageSize: PAGE_SIZE, total, totalPages: Math.ceil(total / PAGE_SIZE) };
}

// ------------------------------------------------------------ public catalog (US-03, US-04, US-05)

/**
 * Only available cars in stock that have a sale price, plus the optional filters.
 * Case and accents are ignored by the column collation, so "MÁZDA" matches "Mazda".
 */
export function catalogCondition(filters: CarFilters): { where: string; params: unknown[] } {
  const conditions = ["c.status = 'Available'", "c.inventory_status = 'In stock'", "c.sale_price IS NOT NULL"];
  const params: unknown[] = [];
  if (filters.brand) {
    conditions.push("c.brand = ?");
    params.push(filters.brand);
  }
  if (filters.model) {
    conditions.push("c.model = ?");
    params.push(filters.model);
  }
  for (const word of (filters.search ?? "").split(/\s+/).filter(Boolean)) {
    conditions.push("(c.brand LIKE ? OR c.model LIKE ?)");
    params.push(`%${escapeLike(word)}%`, `%${escapeLike(word)}%`);
  }
  return { where: conditions.join(" AND "), params };
}

export function listCatalog(page: number, filters: CarFilters): Promise<Paginated<CarSummary>> {
  const { where, params } = catalogCondition(filters);
  return paginate(
    `SELECT c.car_id, c.brand, c.model, c.year, c.mileage, c.sale_price,
            JSON_UNQUOTE(JSON_EXTRACT(c.photos, '$[0]')) AS photo_url
       FROM cars c WHERE ${where} ORDER BY c.created_at DESC, c.car_id DESC`,
    `SELECT COUNT(*) AS total FROM cars c WHERE ${where}`,
    params,
    page,
    (r) => ({ id: r["car_id"], brand: r["brand"], model: r["model"], year: r["year"], mileage: r["mileage"], price: Number(r["sale_price"]), photoUrl: r["photo_url"] }),
  );
}

/** Any status: the page uses `isAvailable` to warn a user who opened it before it was sold or reserved. */
export async function getCatalogCar(id: number): Promise<CarDetail> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT car_id, brand, model, year, version, series, mileage, fuel_type, transmission, color,
            tire_condition, sale_price, status, photos
       FROM cars WHERE car_id = ?`,
    [id],
  );
  const car = rows[0];
  if (!car) throw new HttpError(404, "Car not found");
  return {
    id: car["car_id"],
    brand: car["brand"],
    model: car["model"],
    year: car["year"],
    version: car["version"],
    series: car["series"],
    mileage: car["mileage"],
    fuelType: car["fuel_type"],
    transmission: car["transmission"],
    color: car["color"],
    tireCondition: car["tire_condition"],
    price: num(car["sale_price"]),
    status: car["status"],
    isAvailable: car["status"] === "Available",
    // The first photo is the main one.
    photos: parsePhotos(car["photos"]).map((url, index) => ({ id: index + 1, url, isMain: index === 0 })),
  };
}

// ------------------------------------------------------------ inventory (RegisterAndUpdateInventory, managers)

const INVENTORY_COLUMNS = `car_id, vin, plates, brand, model, year, version, series, mileage, fuel_type,
    transmission, color, status, tire_condition, service_history, purchase_price, base_price, sale_price,
    test_drive_authorized, photos, inventory_status, ${sqlDate("created_at", "created_at")}, ${sqlDate("updated_at", "updated_at")}`;

const DUPLICATE_CAR = "a car with this VIN or these plates is already registered";
const CAR_NOT_FOUND = "the car could not be found";

function toInventoryCar(row: RowDataPacket) {
  return {
    carId: row["car_id"],
    vin: row["vin"],
    plates: row["plates"],
    brand: row["brand"],
    model: row["model"],
    year: row["year"],
    version: row["version"],
    series: row["series"],
    mileage: row["mileage"],
    fuelType: row["fuel_type"],
    transmission: row["transmission"],
    color: row["color"],
    status: row["status"],
    tireCondition: row["tire_condition"],
    serviceHistory: row["service_history"],
    purchasePrice: num(row["purchase_price"]),
    basePrice: num(row["base_price"]),
    salePrice: num(row["sale_price"]),
    testDriveAuthorized: Boolean(row["test_drive_authorized"]),
    photos: parsePhotos(row["photos"]),
    inventoryStatus: row["inventory_status"],
    createdAt: row["created_at"],
    updatedAt: row["updated_at"],
  };
}

/** A car with an active purchase or sale cannot be deleted or change its status. */
async function hasOperationInProgress(carId: number): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT trade_id FROM trades WHERE car_id = ? AND is_active = TRUE LIMIT 1", [carId]);
  return rows.length > 0;
}

/** Fills the defaults and checks the sale price (the manager must confirm a sale below the purchase price). */
function prepareCar(data: Record<string, unknown>): InventoryCar {
  const car = {
    plates: null, version: null, series: null, tireCondition: null, serviceHistory: null, basePrice: null,
    testDriveAuthorized: true, status: "Available", ...data,
  } as InventoryCar;
  if (car.salePrice < car.purchasePrice && data["confirmLowerSalePrice"] !== true) {
    throw new HttpError(400, "the sale price is lower than the purchase price, confirm it to continue");
  }
  return car;
}

const carValues = (c: InventoryCar) => [
  c.vin, c.plates, c.brand, c.model, c.year, c.version, c.series, c.mileage, c.fuelType, c.transmission, c.color,
  c.status, c.tireCondition, c.serviceHistory, c.purchasePrice, c.basePrice, c.salePrice, c.testDriveAuthorized,
];

async function saveCar(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (isDuplicateEntry(error)) throw new HttpError(409, DUPLICATE_CAR);
    throw error;
  }
}

/** Every car in stock, whatever its status (the public catalog only shows "Available" ones). */
export async function listInventory(includeOutOfStock: boolean) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${INVENTORY_COLUMNS} FROM cars ${includeOutOfStock ? "" : "WHERE inventory_status = 'In stock'"} ORDER BY created_at DESC, car_id DESC`,
  );
  return rows.map(toInventoryCar);
}

export async function createCar(data: Record<string, unknown>): Promise<number> {
  const car = prepareCar(data);
  let carId = 0;
  await saveCar(async () => {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO cars (vin, plates, brand, model, year, version, series, mileage, fuel_type, transmission, color,
          status, tire_condition, service_history, purchase_price, base_price, sale_price, test_drive_authorized)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      carValues(car),
    );
    carId = result.insertId;
  });
  return carId;
}

/** Replaces the car's data (every field). */
export async function updateCar(id: number, data: Record<string, unknown>): Promise<void> {
  const car = prepareCar(data);
  const [current] = await pool.execute<RowDataPacket[]>("SELECT status FROM cars WHERE car_id = ? AND inventory_status = 'In stock'", [id]);
  if (!current[0]) throw new HttpError(404, CAR_NOT_FOUND);
  if (current[0]["status"] !== car.status && (await hasOperationInProgress(id))) {
    throw new HttpError(409, "the status cannot change while the car has an operation in progress");
  }
  await saveCar(async () => {
    await pool.execute(
      `UPDATE cars SET vin = ?, plates = ?, brand = ?, model = ?, year = ?, version = ?, series = ?, mileage = ?,
          fuel_type = ?, transmission = ?, color = ?, status = ?, tire_condition = ?, service_history = ?,
          purchase_price = ?, base_price = ?, sale_price = ?, test_drive_authorized = ?
       WHERE car_id = ?`,
      [...carValues(car), id],
    );
  });
}

export async function updateSalePrice(id: number, salePrice: number, confirmLowerSalePrice: boolean): Promise<void> {
  const [cars] = await pool.execute<RowDataPacket[]>("SELECT purchase_price FROM cars WHERE car_id = ? AND inventory_status = 'In stock'", [id]);
  if (!cars[0]) throw new HttpError(404, CAR_NOT_FOUND);
  const purchasePrice = num(cars[0]["purchase_price"]);
  if (purchasePrice !== null && salePrice < purchasePrice && !confirmLowerSalePrice) {
    throw new HttpError(400, "the sale price is lower than the purchase price, confirm it to continue");
  }
  await pool.execute("UPDATE cars SET sale_price = ? WHERE car_id = ?", [salePrice, id]);
}

/** Soft delete: the car leaves the inventory ("Out of stock") but its history stays. */
export async function deleteCar(id: number): Promise<void> {
  if (await hasOperationInProgress(id)) throw new HttpError(409, "the car cannot be deleted while it has an operation in progress");
  const [result] = await pool.execute<ResultSetHeader>(
    "UPDATE cars SET inventory_status = 'Out of stock' WHERE car_id = ? AND inventory_status = 'In stock'",
    [id],
  );
  if (result.affectedRows === 0) throw new HttpError(404, CAR_NOT_FOUND);
}
