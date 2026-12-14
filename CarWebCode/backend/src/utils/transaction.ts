import type { PoolConnection } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";

/**
 * Runs `work` inside one database transaction: commits if it finishes,
 * rolls everything back if it throws (and rethrows the error).
 */
export async function withTransaction<T>(work: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/** True for MySQL "duplicate entry" errors (a UNIQUE key rejected the row). */
export function isDuplicateEntry(error: unknown, key?: string): boolean {
  if (!(error instanceof Error) || !("code" in error) || error.code !== "ER_DUP_ENTRY") return false;
  return key === undefined || error.message.includes(key);
}

/** DECIMAL and nullable columns -> number or null. */
export const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

/** SQL that formats a DATETIME column as "YYYY-MM-DD HH:MM:SS". */
export const sqlDate = (column: string, alias: string) => `DATE_FORMAT(${column}, '%Y-%m-%d %H:%i:%s') AS ${alias}`;

/** cars.photos is a JSON list of URLs (mysql2 may return it parsed or as text). */
export function parsePhotos(value: unknown): string[] {
  let list = value;
  if (typeof value === "string") {
    try { list = JSON.parse(value); } catch { list = []; }
  }
  return Array.isArray(list) ? list.filter((url): url is string => typeof url === "string" && url.length > 0) : [];
}
