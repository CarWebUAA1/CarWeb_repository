import { Router } from "express";
import type { TradeController } from "../controllers/trade.controller.js";
import { authenticateToken, requireStaff } from "../middlewares/auth.middleware.js";

/**
 * Trades (purchases and sales). The customer's side hangs from their appointment link,
 * like the rest of "manage your appointment"; the staff side needs a session.
 */
export function createTradeRouter(controller: TradeController): Router {
  const router = Router();
  router.get("/trades/:id", authenticateToken, requireStaff, controller.getById);
  router.get("/appointments/:id/request", controller.getRequest);
  router.patch("/appointments/:id/request/cancel", controller.cancelRequest);
  return router;
}
