import { Router, type RequestHandler } from "express";
import type { SaleOffersController } from "../controllers/SaleOffers.controller.js";

// Offer my car for sale (US-10): estimate, create the sale request, change the listing price.
export function createSaleOffersRouter(controller: SaleOffersController, writeLimiter: RequestHandler): Router {
    const router = Router();
    router.post('/estimate', controller.estimateOffer);
    router.post('/', writeLimiter, controller.createOffer);
    router.patch('/:id/listing-price', controller.updateListingPrice);
    return router;
}
