import type { Pool, PoolConnection } from "mysql2/promise";

/**
 * Runs `work` inside one database transaction: commits if it finishes,
 * rolls everything back if it throws (and rethrows the error).
 */
export async function withTransaction<T>(pool: Pool, work: (conn: PoolConnection) => Promise<T>): Promise<T> {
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
