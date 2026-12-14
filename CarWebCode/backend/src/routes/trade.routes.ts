import { Router } from "express";
import * as trades from "../controllers/trade.controller.js";
import { managerOnly, staffOnly } from "../middlewares/auth.middleware.js";
import { publicWriteLimiter } from "../middlewares/rateLimit.js";
import { cancelRequestRules, requestRules } from "../validators/appointment.validators.js";
import * as rules from "../validators/trade.validators.js";

/**
 * Trades (purchases and sales). Mounted at the API root because they live under several
 * prefixes. The customer's side hangs from their appointment link; the staff side needs a session.
 */
const router = Router();

// Flow 4: price quote (US-11), purchase request (US-09) and sale offer (US-10). Public.
router.get("/cars/:id/quote", rules.quoteRules, trades.quote);
router.get("/purchase-requests/slots", rules.slotsRules, trades.slots);
router.post("/purchase-requests", publicWriteLimiter, rules.purchaseRequestRules, trades.createPurchaseRequest);
router.post("/sale-offers/estimate", rules.estimateRules, trades.estimate);
router.post("/sale-offers", publicWriteLimiter, rules.saleOfferRules, trades.createOffer);
router.patch("/sale-offers/:id/listing-price", rules.listingPriceRules, trades.listingPrice);
router.get("/appointments/:id/request", requestRules, trades.getRequest);
router.patch("/appointments/:id/request/cancel", cancelRequestRules, trades.cancelRequest);

// Flow 6 (US-17, US-18, US-19)
router.get("/trades", ...staffOnly, rules.listTradesRules, trades.list);
router.get("/trades/:id", ...staffOnly, rules.tradeIdRules, trades.review);
router.post("/trades/:id/register", ...staffOnly, rules.registerRules, trades.register);
router.get("/trades/:id/contract", ...staffOnly, rules.tradeIdRules, trades.downloadContract);
router.post("/trades/:id/contract", ...staffOnly, rules.tradeIdRules, trades.regenerate);
router.post("/trades/:id/cancel", ...staffOnly, rules.cancelTradeRules, trades.cancel);
router.post("/trades/:id/approve", ...managerOnly, rules.approveRules, trades.approve);
router.post("/trades/:id/reject", ...managerOnly, rules.rejectRules, trades.reject);
router.post("/trades/:id/return", ...managerOnly, rules.returnRules, trades.returnToEmployee);

// Minimal flow 5: what flow 6 needs before a trade can be registered.
router.post("/trades/:id/inspection", ...staffOnly, rules.inspectionRules, trades.inspection);
router.patch("/trades/:id/documents", ...staffOnly, rules.documentRules, trades.documents);
router.patch("/trades/:id/appointment/complete", ...staffOnly, rules.tradeIdRules, trades.completeAppointment);

export default router;
