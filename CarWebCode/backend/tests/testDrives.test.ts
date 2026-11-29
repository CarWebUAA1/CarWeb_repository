import { Router } from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestDriveController } from "../src/controllers/testDrive.controller.js";
import type {
  PendingTestDriveAppointmentDto,
  ScheduleTestDriveDto,
  UpcomingTestDriveDto,
} from "../src/dtos/testDrives/TestDriveDto.js";
import type { ScheduleResult, TestDriveRepository } from "../src/repositories/testDrive.repository.js";
import { createTestDriveRouter } from "../src/routes/testDrive.routes.js";
import { Server } from "../src/server.js";
import { TestDriveService } from "../src/services/testDrive.service.js";

/** Fake repository that keeps test drives in memory and applies the same overlap rule. */
class FakeTestDriveRepository implements TestDriveRepository {
  drives: Array<ScheduleTestDriveDto & { id: number }> = [
    { id: 1, appointmentId: 3, employeeId: 2, carId: 2, scheduleStart: "2026-11-20 16:00:00", scheduleEnd: "2026-11-20 16:45:00" },
  ];
  inputs: ScheduleTestDriveDto[] = [];
  forced: ScheduleResult | null = null;
  pending: PendingTestDriveAppointmentDto[] = [
    { appointmentId: 9, clientName: "Carlos Vega", appointmentDatetime: "2026-11-20 17:00:00", carId: 2, car: "Honda Civic 2019" },
  ];
  upcoming: UpcomingTestDriveDto[] = [
    { id: 1, scheduleStart: "2026-11-20 16:00:00", scheduleEnd: "2026-11-20 16:45:00", carId: 2, car: "Honda Civic 2019", clientName: "Laura Rios", employeeName: "Luis Medina" },
  ];

  async listPendingAppointments() {
    return this.pending;
  }

  async listUpcoming() {
    return this.upcoming;
  }

  async scheduleIfFree(input: ScheduleTestDriveDto): Promise<ScheduleResult> {
    this.inputs.push(input);
    if (this.forced) return this.forced;
    const overlap = this.drives.find(
      (d) => d.carId === input.carId && d.scheduleStart < input.scheduleEnd && d.scheduleEnd > input.scheduleStart,
    );
    if (overlap) {
      return { ok: false, reason: "overlap", overlapping: { id: overlap.id, scheduleStart: overlap.scheduleStart, scheduleEnd: overlap.scheduleEnd } };
    }
    const created = { id: this.drives.length + 1, ...input };
    this.drives.push(created);
    return { ok: true, testDrive: created };
  }
}

const SECRET = "test-drive-test-secret";
/** Session token of a staff member; the employee id is the token subject. */
const bearer = (role = "employee", staffId = "7") => `Bearer ${jwt.sign({ role }, SECRET, { subject: staffId })}`;

const valid = {
  appointmentId: 9,
  carId: 2,
  scheduleStart: "2026-11-20T17:00",
  scheduleEnd: "2026-11-20T17:45",
};

function createApp(repo: FakeTestDriveRepository) {
  const routes = Router();
  routes.use("/test-drives", createTestDriveRouter(new TestDriveController(new TestDriveService(repo))));
  return new Server({ port: 0, routes }).server;
}

describe("POST /api/v1/test-drives", () => {
  let repo: FakeTestDriveRepository;
  let app: Server["server"];
  const schedule = (body: object, auth = bearer()) =>
    request(app).post("/api/v1/test-drives").set("Authorization", auth).send(body);

  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", SECRET);
    repo = new FakeTestDriveRepository();
    app = createApp(repo);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("schedules a test drive that does not overlap and normalizes the datetimes", async () => {
    const res = await schedule(valid);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: 2,
      carId: 2,
      scheduleStart: "2026-11-20 17:00:00",
      scheduleEnd: "2026-11-20 17:45:00",
    });
  });

  it("uses the logged-in staff member as the employee and ignores employeeId in the body", async () => {
    const res = await schedule({ ...valid, employeeId: 99 }, bearer("employee", "7"));
    expect(res.status).toBe(201);
    expect(repo.inputs[0]?.employeeId).toBe(7);
  });

  it("lets a manager schedule a test drive", async () => {
    const res = await schedule(valid, bearer("manager", "1"));
    expect(res.status).toBe(201);
    expect(repo.inputs[0]?.employeeId).toBe(1);
  });

  it("rejects a request without a token with 401", async () => {
    const res = await request(app).post("/api/v1/test-drives").send(valid);
    expect(res.status).toBe(401);
    expect(repo.inputs).toHaveLength(0);
  });

  it("rejects a token without a staff role with 403", async () => {
    const res = await schedule(valid, bearer("customer"));
    expect(res.status).toBe(403);
    expect(repo.inputs).toHaveLength(0);
  });

  it("allows a test drive that starts exactly when the previous one ends", async () => {
    const res = await schedule({ ...valid, scheduleStart: "2026-11-20 16:45", scheduleEnd: "2026-11-20 17:30" });
    expect(res.status).toBe(201);
  });

  it.each([
    ["starts inside", "2026-11-20 16:30", "2026-11-20 17:15"],
    ["ends inside", "2026-11-20 15:30", "2026-11-20 16:15"],
    ["contains it", "2026-11-20 15:00", "2026-11-20 18:00"],
    ["is inside it", "2026-11-20 16:10", "2026-11-20 16:20"],
  ])("rejects a test drive that %s an existing one with 409", async (_case, scheduleStart, scheduleEnd) => {
    const res = await schedule({ ...valid, scheduleStart, scheduleEnd });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("The car already has a test drive from 2026-11-20 16:00:00 to 2026-11-20 16:45:00");
  });

  it("allows the same time range for a different car", async () => {
    const res = await schedule({ ...valid, carId: 3, scheduleStart: "2026-11-20 16:00", scheduleEnd: "2026-11-20 16:45" });
    expect(res.status).toBe(201);
  });

  it.each([
    ["a missing carId", { ...valid, carId: undefined }, "carId must be a positive integer"],
    ["a badly formatted date", { ...valid, scheduleStart: "20/11/2026 17:00" }, "scheduleStart must be a datetime like 2026-11-20 16:00"],
    ["an impossible date", { ...valid, scheduleEnd: "2026-02-30 10:00" }, "scheduleEnd is not a valid date and time"],
    ["an end before the start", { ...valid, scheduleEnd: "2026-11-20 16:59" }, "scheduleEnd must be after scheduleStart"],
    ["an end equal to the start", { ...valid, scheduleEnd: "2026-11-20 17:00" }, "scheduleEnd must be after scheduleStart"],
  ])("rejects %s with 400", async (_case, body, message) => {
    const res = await schedule(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
    expect(repo.inputs).toHaveLength(0);
  });

  it.each([
    ["car-not-found", 404, "Car not found"],
    ["staff-not-found", 404, "Staff member not found"],
    ["appointment-not-found", 404, "Appointment not found"],
    ["not-a-test-drive-appointment", 409, "The appointment is not a test drive appointment"],
    ["appointment-already-has-test-drive", 409, "The appointment already has a test drive"],
  ] as const)("maps %s to %i", async (reason, status, message) => {
    repo.forced = { ok: false, reason };
    const res = await schedule(valid);
    expect(res.status).toBe(status);
    expect(res.body.error).toBe(message);
  });
});

describe("GET /api/v1/test-drives", () => {
  let repo: FakeTestDriveRepository;
  let app: Server["server"];

  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", SECRET);
    repo = new FakeTestDriveRepository();
    app = createApp(repo);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("lists the upcoming test drives", async () => {
    const res = await request(app).get("/api/v1/test-drives").set("Authorization", bearer());
    expect(res.status).toBe(200);
    expect(res.body).toEqual(repo.upcoming);
  });

  it("lists the test drive appointments still to schedule", async () => {
    const res = await request(app).get("/api/v1/test-drives/pending-appointments").set("Authorization", bearer());
    expect(res.status).toBe(200);
    expect(res.body).toEqual(repo.pending);
  });

  it.each(["/api/v1/test-drives", "/api/v1/test-drives/pending-appointments"])(
    "keeps %s private: 401 without a token",
    async (path) => {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    },
  );
});
