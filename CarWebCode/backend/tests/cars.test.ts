import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "./helpers.ts";
import { pool as db } from "./mockDb.ts";

vi.mock("../src/conf/dbConnection.ts", () => import("./mockDb.ts"));

const row = { car_id: 7, brand: "Mazda", model: "3", year: 2022, mileage: 20000, sale_price: "350000.00", photo_url: null };

describe("public catalog (US-03, US-05)", () => {
  beforeEach(() => db.query.mockReset());

  it("lists available cars with pagination", async () => {
    db.query.mockResolvedValueOnce([[row]]).mockResolvedValueOnce([[{ total: 1 }]]);
    const res = await request(app()).get("/api/v1/cars?page=1&brand=Mazda");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [{ id: 7, brand: "Mazda", model: "3", year: 2022, mileage: 20000, price: 350000, photoUrl: null }],
      page: 1,
      pageSize: 20,
      total: 1,
      totalPages: 1,
    });
  });

  it("answers 400 for an invalid page", async () => {
    const res = await request(app()).get("/api/v1/cars?page=0");
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("page must be a positive integer");
  });

  it("shows a car's details and whether it is still available", async () => {
    db.query.mockResolvedValueOnce([[{ ...row, status: "Reserved", color: "Red", photos: ["a.jpg"] }]]);
    const res = await request(app()).get("/api/v1/cars/7");
    expect(res.status).toBe(200);
    expect(res.body.isAvailable).toBe(false);
    expect(res.body.photos).toEqual([{ id: 1, url: "a.jpg", isMain: true }]);
  });

  it("answers 404 for a car that does not exist", async () => {
    db.query.mockResolvedValueOnce([[]]);
    const res = await request(app()).get("/api/v1/cars/99");
    expect(res.status).toBe(404);
  });

  it("keeps the inventory for managers only", async () => {
    const res = await request(app()).get("/api/v1/cars/getAllCars");
    expect(res.status).toBe(401);
  });
});
