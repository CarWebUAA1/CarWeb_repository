import bcrypt from "bcryptjs";
import { Router } from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../src/conf/dbConnection.js";
import { LOCKOUT_MINUTES, MAX_FAILED_LOGINS, loginUser } from "../src/controllers/userController.js";
import { createLoginLimiter } from "../src/middlewares/rateLimit.js";
import usersRoutes from "../src/routes/userRoutes.js";
import { Server } from "../src/server.js";

vi.mock("../src/conf/dbConnection.js", () => ({
  pool: { execute: vi.fn() },
}));

const SECRET = "login-test-secret";
const PASSWORD = "CorrectPassword1";
const OK = [{ affectedRows: 1 }, []];
let passwordHash = "";

/** The staff row the login SELECT returns. `is_locked` is computed by MySQL (0 or 1). */
const staffRow = (isLocked = 0) => [[{
  staff_id: 2, name: "Ana Torres", email: "ana@carweb.test", password_hash: passwordHash, role: "Employee", is_locked: isLocked,
}], []];

function createApp(routes = usersRoutes) {
  const router = Router();
  router.use("/users", routes);
  return new Server({ port: 0, routes: router }).server;
}

const login = (app: Server["server"], password: string) =>
  request(app).post("/api/v1/users/login").send({ email: "ana@carweb.test", password });

describe("POST /api/v1/users/login", () => {
  let app: Server["server"];

  beforeAll(async () => {
    passwordHash = await bcrypt.hash(PASSWORD, 4); // low cost: only to keep the tests fast
  });

  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", SECRET);
    vi.mocked(pool.execute).mockReset();
    app = createApp();
  });

  afterEach(() => vi.unstubAllEnvs());

  it("returns a token for the right password and clears the failed attempts", async () => {
    vi.mocked(pool.execute).mockResolvedValueOnce(staffRow() as never).mockResolvedValueOnce(OK as never);

    const res = await login(app, PASSWORD);

    expect(res.status).toBe(200);
    expect(jwt.verify(res.body.token, SECRET)).toMatchObject({ sub: "2", role: "employee" });
    const [resetSql, resetParams] = vi.mocked(pool.execute).mock.calls[1]!;
    expect(resetSql).toContain("failed_attempts = 0, locked_until = NULL");
    expect(resetParams).toEqual([2]);
  });

  it("counts a wrong password and answers the generic message", async () => {
    vi.mocked(pool.execute).mockResolvedValueOnce(staffRow() as never).mockResolvedValueOnce(OK as never);

    const res = await login(app, "WrongPassword1");

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid email or password.");
    const [sql, params] = vi.mocked(pool.execute).mock.calls[1]!;
    // The 3rd consecutive failure locks the account for 15 minutes and restarts the count.
    expect(sql).toContain("locked_until = IF(failed_attempts + 1 >= ?, NOW() + INTERVAL ? MINUTE, NULL)");
    expect(sql).toContain("failed_attempts = IF(failed_attempts + 1 >= ?, 0, failed_attempts + 1)");
    expect(params).toEqual([MAX_FAILED_LOGINS, LOCKOUT_MINUTES, MAX_FAILED_LOGINS, 2]);
  });

  it("rejects a locked account with 423 even with the right password", async () => {
    vi.mocked(pool.execute).mockResolvedValueOnce(staffRow(1) as never);

    const res = await login(app, PASSWORD);

    expect(res.status).toBe(423);
    expect(res.body.message).toBe("Too many failed attempts. The account is locked for 15 minutes.");
    expect(res.body.token).toBeUndefined();
    expect(pool.execute).toHaveBeenCalledTimes(1); // no counter change while locked
  });

  it("answers the same message for an unknown email and counts nothing", async () => {
    vi.mocked(pool.execute).mockResolvedValueOnce([[], []] as never);

    const res = await login(app, PASSWORD);

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid email or password.");
    expect(pool.execute).toHaveBeenCalledTimes(1);
  });

  it("returns 400 without email or password", async () => {
    const res = await request(app).post("/api/v1/users/login").send({ email: "ana@carweb.test" });
    expect(res.status).toBe(400);
    expect(pool.execute).not.toHaveBeenCalled();
  });
});

describe("login rate limit per IP", () => {
  beforeAll(async () => {
    passwordHash = await bcrypt.hash(PASSWORD, 4);
  });

  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", SECRET);
    vi.mocked(pool.execute).mockReset();
    vi.mocked(pool.execute).mockImplementation(async (sql: unknown) =>
      (String(sql).trimStart().startsWith("SELECT") ? staffRow() : OK) as never,
    );
  });

  afterEach(() => vi.unstubAllEnvs());

  function limitedApp(limit: number) {
    const routes = Router();
    // The limiter is skipped while the tests run; this test turns it on with a small limit.
    routes.post("/login", createLoginLimiter({ limit, skip: () => false }), loginUser);
    return createApp(routes);
  }

  it("answers 429 after too many failed logins from the same IP", async () => {
    const app = limitedApp(2);
    expect((await login(app, "Wrong1")).status).toBe(401);
    expect((await login(app, "Wrong2")).status).toBe(401);

    const res = await login(app, "Wrong3");

    expect(res.status).toBe(429);
    expect(res.body.message).toBe("Too many failed login attempts from this device. Try again in 15 minutes.");
  });

  it("does not count successful logins", async () => {
    const app = limitedApp(2);
    for (let i = 0; i < 3; i++) {
      expect((await login(app, PASSWORD)).status).toBe(200);
    }
  });
});
