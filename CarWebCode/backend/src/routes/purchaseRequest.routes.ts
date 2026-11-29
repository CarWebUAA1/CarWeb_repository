import { Router, type RequestHandler } from "express";
import type { PurchaseRequestController } from "../controllers/purchaseRequest.controller.js";

/**
 * Public routes of US-09 (customers have no account). Mounted at the API root because
 * they live under two prefixes: /cars/:id/quote and /purchase-requests.
 */
export function createPurchaseRequestRouter(controller: PurchaseRequestController, writeLimiter: RequestHandler): Router {
  const router = Router();
  router.get("/cars/:id/quote", controller.quote);
  router.get("/purchase-requests/slots", controller.slots);
  router.post("/purchase-requests", writeLimiter, controller.create);
  return router;
}
