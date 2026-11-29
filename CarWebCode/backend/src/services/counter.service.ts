import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { localDateTime } from "../utils/logger.js";

export type CounterName = "contract" | "receipt";

const PREFIX: Record<CounterName, string> = { contract: "CT", receipt: "RC" };

/** formatNumber("contract", 2026, 7) -> "CT-2026-0007". */
export function formatNumber(counter: CounterName, year: number, value: number): string {
  return `${PREFIX[counter]}-${year}-${String(value).padStart(4, "0")}`;
}

/** The dealership's year (America/Mexico_City), not the server's. */
export function localYear(date: Date = new Date()): number {
  return Number(localDateTime(date).slice(0, 4));
}

/**
 * D4: the next contract or receipt number, taken INSIDE the caller's transaction.
 * The counter row stays locked until that transaction ends, so two transactions never
 * get the same number, and a rollback gives the number back.
 */
export async function nextNumber(conn: PoolConnection, counter: CounterName, year: number): Promise<string> {
  // The first document of the year creates its row.
  await conn.execute(
    `INSERT INTO document_counters (counter_name, counter_year, last_number) VALUES (?, ?, 0)
     ON DUPLICATE KEY UPDATE last_number = last_number`,
    [counter, year],
  );
  await conn.execute(
    "UPDATE document_counters SET last_number = LAST_INSERT_ID(last_number + 1) WHERE counter_name = ? AND counter_year = ?",
    [counter, year],
  );
  // LAST_INSERT_ID() belongs to this connection, so another transaction cannot change it.
  const [rows] = await conn.query<RowDataPacket[]>("SELECT LAST_INSERT_ID() AS value");
  return formatNumber(counter, year, Number(rows[0]?.["value"]));
}
