import { Router } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../src/conf/dbConnection.js";
import { SaleOffersController } from "../src/controllers/SaleOffers.controller.js";
import { createSaleOffersRouter } from "../src/routes/SaleOffers.routes.js";
import type { SaleOfferService } from "../src/services/saleOffer.service.js";
import { Server } from "../src/server.js";

//false conexion
const connection = vi.hoisted(() => ({
  beginTransaction: vi.fn(),
  execute: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
}));

vi.mock("../src/conf/dbConnection.js", () => ({
  pool: { getConnection: vi.fn(), execute: vi.fn() },
}));

const OK = [{ affectedRows: 1 }, []];

function tradeRow(changes: object = {}) {
  return [[{
    trade_type: "Sale", status: "In progress", is_active: 1, estimated_price: "220500.00",
    listing_price: "220500.00", employee_id: 3, client_email: "sofia.mendez@example.com", in_cooldown: null, ...changes,
  }], []];
}

describe("Offer my car for sale: listing price", () => {
  let app: Server["server"];

  beforeEach(() => {
    //calls get cleaned
    Object.values(connection).forEach((fn) => fn.mockReset());
    vi.mocked(pool.execute).mockReset();
    vi.mocked(pool.getConnection).mockReset();
    vi.mocked(pool.getConnection).mockResolvedValue(connection as never);

    const routes = Router();
    // The estimate and the offer are covered against MySQL in flow4.integration.test.ts;
    // here only the listing price change, which still talks to the pool directly.
    const controller = new SaleOffersController({} as SaleOfferService);
    routes.use("/sale-offers", createSaleOffersRouter(controller, (_req, _res, next) => next()));
    app = new Server({ port: 0, routes }).server;
  });

  describe("PATCH /api/v1/sale-offers/:id/listing-price", () => {
    const changePrice = (body: object) => request(app).patch("/api/v1/sale-offers/3/listing-price").send(body);

    it("changes the price, notifies the employee and logs the change", async () => {
      connection.execute
        .mockResolvedValueOnce(tradeRow())
        .mockResolvedValueOnce(OK)
        .mockResolvedValueOnce(OK)
        .mockResolvedValueOnce(OK);

      const res = await changePrice({ token: "abc", listingPrice: 230000 });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ previousPrice: 220500, listingPrice: 230000 });
      expect(connection.execute.mock.calls[3]?.[1]).toEqual([
        "sofia.mendez@example.com", 3, "Listing price changed", 220500, 220500, 230000,
      ]);
      expect(connection.commit).toHaveBeenCalledTimes(1);
    });

    it("returns 409 when the price was changed less than 24 hours ago", async () => {
      connection.execute.mockResolvedValueOnce(tradeRow({ in_cooldown: 1 }));

      const res = await changePrice({ token: "abc", listingPrice: 230000 });

      expect(res.status).toBe(409);
      expect(connection.rollback).toHaveBeenCalledTimes(1);
    });

    it("returns 400 when the price is more than 10% above the estimate", async () => {
      connection.execute.mockResolvedValueOnce(tradeRow());

      const res = await changePrice({ token: "abc", listingPrice: 250000 });

      expect(res.status).toBe(400);
      expect(connection.rollback).toHaveBeenCalledTimes(1);
    });

    it.each([19999, "230000", 230000.123])("returns 400 for the invalid price %s", async (listingPrice) => {
      const res = await changePrice({ token: "abc", listingPrice });

      expect(res.status).toBe(400);
      expect(pool.getConnection).not.toHaveBeenCalled();
    });

    it("returns 409 when the sale request is no longer in progress", async () => {
      connection.execute.mockResolvedValueOnce(tradeRow({ status: "Completed", is_active: 0 }));

      const res = await changePrice({ token: "abc", listingPrice: 230000 });

      expect(res.status).toBe(409);
    });

    it("returns 404 when the trade or the token is wrong", async () => {
      connection.execute.mockResolvedValueOnce([[], []]);

      const res = await changePrice({ token: "wrong", listingPrice: 230000 });

      expect(res.status).toBe(404);
    });
  });
});