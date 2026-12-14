import bcrypt from "bcryptjs";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "./helpers.ts";
import { pool as db } from "./mockDb.ts";

vi.mock("../src/conf/dbConnection.ts", () => import("./mockDb.ts"));

process.env["JWT_SECRET"] = "test-secret";
const hash = bcrypt.hashSync("12345678", 4);
const staff = { staff_id: 1, name: "Ana", email: "ana@carweb.com", password_hash: hash, role: "manager", is_locked: 0 };

describe("POST /api/v1/users/login", () => {
  beforeEach(() => {
    db.execute.mockReset();
    db.execute.mockResolvedValue([[]]);
  });

  it("returns a token and the user with the right password", async () => {
    db.execute.mockResolvedValueOnce([[staff]]);
    const res = await request(app()).post("/api/v1/users/login").send({ email: "ana@carweb.com", password: "12345678" });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({ id: 1, name: "Ana", email: "ana@carweb.com", role: "manager" });
  });

  it("answers 401 with a wrong password", async () => {
    db.execute.mockResolvedValueOnce([[staff]]);
    const res = await request(app()).post("/api/v1/users/login").send({ email: "ana@carweb.com", password: "wrong" });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid email or password.");
  });

  it("answers 423 when the account is locked", async () => {
    db.execute.mockResolvedValueOnce([[{ ...staff, is_locked: 1 }]]);
    const res = await request(app()).post("/api/v1/users/login").send({ email: "ana@carweb.com", password: "12345678" });
    expect(res.status).toBe(423);
  });

  it("answers 400 without email or password", async () => {
    const res = await request(app()).post("/api/v1/users/login").send({ email: "" });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Email and password are required.");
  });
});
