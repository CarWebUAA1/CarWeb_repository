import { vi } from "vitest";

// Replaces src/conf/dbConnection.ts in every test file (vi.mock), so no test needs a database.
export const pool = {
  execute: vi.fn(),
  query: vi.fn(),
  getConnection: vi.fn(),
};

/** A connection for withTransaction: it answers like the pool. */
export const conn = {
  execute: pool.execute,
  query: pool.query,
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
};
