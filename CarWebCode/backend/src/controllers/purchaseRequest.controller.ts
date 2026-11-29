import type { Request, Response } from "express";
import type { PurchaseRequestService } from "../services/purchaseRequest.service.js";
import { parseId } from "../validators/appointment.js";
import { parsePaymentMethod, parsePurchaseRequest } from "../validators/purchaseRequest.js";

/** US-09 Request to buy a car, and the price quote of US-11. All public: customers have no account. */
export class PurchaseRequestController {
  constructor(private readonly service: PurchaseRequestService) {}

  // GET /cars/:id/quote?paymentMethod=Cash -> price breakdown, not saved
  quote = async (req: Request, res: Response): Promise<void> => {
    const carId = parseId(req.params["id"], "car id");
    const paymentMethod = parsePaymentMethod(req.query["paymentMethod"]);
    res.status(200).json(await this.service.quote(carId, paymentMethod));
  };

  // GET /purchase-requests/slots?carId=1 -> free times within the next 72 hours
  slots = async (req: Request, res: Response): Promise<void> => {
    const carId = parseId(req.query["carId"], "carId");
    res.status(200).json({ carId, slots: await this.service.freeSlots(carId) });
  };

  // POST /purchase-requests
  create = async (req: Request, res: Response): Promise<void> => {
    const input = parsePurchaseRequest(req.body);
    res.status(201).json(await this.service.requestPurchase(input));
  };
}
