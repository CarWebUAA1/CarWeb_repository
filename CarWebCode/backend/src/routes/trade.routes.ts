import { Router } from "express";
import type { TradeController } from "../controllers/trade.controller.js";
import type { TradeClosingController } from "../controllers/tradeClosing.controller.js";
import { authenticateToken, requireManager, requireStaff } from "../middlewares/auth.middleware.js";

/**
 * Trades (purchases and sales). The customer's side hangs from their appointment link,
 * like the rest of "manage your appointment"; the staff side needs a session.
 * Hiding a button is not security: every staff route checks the session and the role here.
 */
export function createTradeRouter(controller: TradeController, closing: TradeClosingController): Router {
  const router = Router();
  const staff = [authenticateToken, requireStaff];
  const manager = [authenticateToken, requireManager];

  // Flow 6 (US-17, US-18, US-19)
  router.get("/trades", ...staff, closing.list);
  router.get("/trades/:id", ...staff, closing.getReview);
  router.post("/trades/:id/register", ...staff, closing.register);
  router.get("/trades/:id/contract", ...staff, closing.downloadContract);
  router.post("/trades/:id/contract", ...staff, closing.regenerateContract);
  router.post("/trades/:id/cancel", ...staff, closing.cancel);
  router.post("/trades/:id/approve", ...manager, closing.approve);
  router.post("/trades/:id/reject", ...manager, closing.reject);
  router.post("/trades/:id/return", ...manager, closing.returnToEmployee);

  // Minimal flow 5: what flow 6 needs before a trade can be registered.
  router.post("/trades/:id/inspection", ...staff, closing.recordInspection);
  router.patch("/trades/:id/documents", ...staff, closing.setDocumentStatus);
  router.patch("/trades/:id/appointment/complete", ...staff, closing.completeAppointment);

  // Customer side (flow 4)
  router.get("/appointments/:id/request", controller.getRequest);
  router.patch("/appointments/:id/request/cancel", controller.cancelRequest);
  return router;
}
