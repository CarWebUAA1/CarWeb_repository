/**
 * Real MySQL database for the integration tests of flows 4 and 6 (concurrency, UNIQUE keys,
 * CHECK constraints and transactions can only be tested against MySQL itself).
 *
 * It is a separate database, `carweb_test` (or `carweb_test_<suite>`, so suites that run in
 * parallel never share one), created from sql/schema.sql and sql/seed.sql with the credentials
 * of backend/.env. The development database `carweb` is never touched.
 * If MySQL cannot be reached, the integration tests are skipped (see canUseTestDatabase).
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".env"), quiet: true });

export const TEST_DB_NAME = "carweb_test";
const SQL_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "sql");

function assertTestDatabase(name: string) {
  // Safety net: these helpers drop and truncate, so they only ever work on a test database.
  if (name !== TEST_DB_NAME && !/^carweb_test_[a-z0-9]+$/.test(name)) {
    throw new Error(`Refusing to reset the database "${name}"`);
  }
}

async function adminConnection(database?: string) {
  return mysql.createConnection({
    host: process.env["DB_HOST"],
    port: Number(process.env["DB_PORT"] ?? 3306),
    user: process.env["DB_USER"],
    password: process.env["DB_PASSWORD"],
    multipleStatements: true,
    ...(database ? { database } : {}),
  });
}

/** Rewrites "CREATE DATABASE ... carweb" and "USE carweb;" so the script runs on the test database. */
async function readScript(file: string, name: string): Promise<string> {
  const sql = await readFile(join(SQL_DIR, file), "utf8");
  return sql
    .replace(/CREATE DATABASE IF NOT EXISTS carweb\b/g, `CREATE DATABASE IF NOT EXISTS ${name}`)
    .replace(/USE carweb;/g, `USE ${name};`);
}

export async function canUseTestDatabase(): Promise<boolean> {
  if (!process.env["DB_USER"]) return false;
  try {
    const conn = await adminConnection();
    await conn.end();
    return true;
  } catch {
    return false;
  }
}

/** Drops and creates the test database from schema.sql (once per test run). */
export async function createTestDatabase(name = TEST_DB_NAME): Promise<void> {
  assertTestDatabase(name);
  const conn = await adminConnection();
  try {
    await conn.query(`DROP DATABASE IF EXISTS ${name}`);
    await conn.query(await readScript("schema.sql", name));
  } finally {
    await conn.end();
  }
}

/** Empties every table and loads seed.sql again (before each test). */
export async function resetTestData(name = TEST_DB_NAME): Promise<void> {
  assertTestDatabase(name);
  const conn = await adminConnection(name);
  try {
    const [tables] = await conn.query<mysql.RowDataPacket[]>(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'",
      [name],
    );
    // TRUNCATE ignores the triggers that forbid deleting stock movements.
    const truncate = tables.map((t) => `TRUNCATE TABLE \`${t["name"]}\`;`).join("\n");
    await conn.query(`SET FOREIGN_KEY_CHECKS = 0;\n${truncate}\nSET FOREIGN_KEY_CHECKS = 1;`);
    await conn.query(await readScript("seed.sql", name));
  } finally {
    await conn.end();
  }
}

/** A connection to the test database for the assertions of the tests. */
export function testConnection(name = TEST_DB_NAME) {
  return adminConnection(name);
}

/** Drops a suite's own database when it finishes. */
export async function dropTestDatabase(name: string): Promise<void> {
  assertTestDatabase(name);
  const conn = await adminConnection();
  try {
    await conn.query(`DROP DATABASE IF EXISTS ${name}`);
  } finally {
    await conn.end();
  }
}
