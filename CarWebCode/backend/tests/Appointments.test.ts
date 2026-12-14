import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "./helpers.ts";
import { conn, pool as db } from "./mockDb.ts";

vi.mock("../src/conf/dbConnection.ts", () => import("./mockDb.ts"));

/** Next Monday at 10:00, always within 30 days and inside business hours. */
function nextMonday(): string {
  const date = new Date();
  date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} 10:00`;
}

const appointment = {
  clientName: "Sofia Mendez",
  clientPhone: "449 123 4567",
  clientEmail: "sofia@example.com",
  carId: 3,
  appointmentType: "Viewing",
  appointmentDatetime: nextMonday(),
};

describe("POST /api/v1/appointments (ScheduleAnAppointment)", () => {
  beforeEach(() => {
    db.execute.mockReset();
    db.getConnection.mockResolvedValue(conn);
  });

  it("creates the appointment and returns the token of the manage link", async () => {
    db.execute.mockResolvedValueOnce([[{ status: "Available" }]]).mockResolvedValueOnce([{ insertId: 12 }]);
    const res = await request(app()).post("/api/v1/appointments").send(appointment);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ appointmentId: 12, status: "Pending", manageToken: expect.any(String) });
    expect(conn.commit).toHaveBeenCalled();
  });

  it("answers 409 when the car is not available", async () => {
    db.execute.mockResolvedValueOnce([[{ status: "Sold" }]]);
    const res = await request(app()).post("/api/v1/appointments").send(appointment);
    expect(res.status).toBe(409);
    expect(conn.rollback).toHaveBeenCalled();
  });

  it("refuses a time outside business hours", async () => {
    const res = await request(app()).post("/api/v1/appointments").send({ ...appointment, appointmentDatetime: nextMonday().replace("10:00", "20:00") });
    expect(res.status).toBe(400);
  });

  it("refuses an invalid email", async () => {
    const res = await request(app()).post("/api/v1/appointments").send({ ...appointment, clientEmail: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("clientEmail must be a valid email address");
  });

  it("keeps the list for the staff", async () => {
    const res = await request(app()).get("/api/v1/appointments");
    expect(res.status).toBe(401);
  });
});
