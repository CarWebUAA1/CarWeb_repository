import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { matchedData } from "express-validator";
import { getContractPdf, regenerateContract } from "../services/contract.service.js";
import { freeSlots, requestPurchase, type PurchaseRequestInput } from "../services/purchaseRequest.service.js";
import { quoteCar } from "../services/pricing.service.js";
import { createSaleOffer, estimateSale, updateListingPrice } from "../services/saleOffer.service.js";
import { cancelCustomerRequest, getCustomerRequest } from "../services/trade.service.js";
import * as closing from "../services/tradeClosing.service.js";
import type { CarOffer } from "../models/car.model.js";

// ------------------------------------------------- flow 4 (customers, no account)

// GET /cars/:id/quote?paymentMethod=Cash -> price breakdown, not saved
export const quote = async (req: Request, res: Response) => {
  const { id, paymentMethod } = matchedData(req);
  res.json(await quoteCar(id, paymentMethod));
};
// GET /purchase-requests/slots?carId=1 -> free times within the next 72 hours
export const slots = async (req: Request, res: Response) => {
  const { carId } = matchedData(req);
  res.json({ carId, slots: await freeSlots(carId) });
};
export const createPurchaseRequest = async (req: Request, res: Response) => {
  res.status(201).json(await requestPurchase(matchedData(req) as PurchaseRequestInput));
};
export const estimate = async (req: Request, res: Response) => {
  res.json(await estimateSale(matchedData(req) as CarOffer));
};
export const createOffer = async (req: Request, res: Response) => {
  const { appointmentId, token, photos, vin, plates = null, ...car } = matchedData(req);
  res.status(201).json(await createSaleOffer({ car: { ...(car as CarOffer), vin, plates }, appointmentId, token, photos }));
};
export const listingPrice = async (req: Request, res: Response) => {
  const { id, token, listingPrice } = matchedData(req);
  res.json(await updateListingPrice(id, token, listingPrice));
};
// The request created from the customer's appointment (token in the X-Manage-Token header).
export const getRequest = async (req: Request, res: Response) => {
  res.json(await getCustomerRequest(matchedData(req)["id"], String(req.get("X-Manage-Token")).trim()));
};
export const cancelRequest = async (req: Request, res: Response) => {
  const { id, token } = matchedData(req);
  res.json(await cancelCustomerRequest(id, token));
};

// ------------------------------------------------- flow 6 (staff)

export const list = async (req: Request, res: Response) => {
  const { status = null, assignedToMe } = matchedData(req);
  res.json(await closing.listTrades(status, assignedToMe === "true" ? req.auth!.userId : null));
};
export const review = async (req: Request, res: Response) => {
  res.json(await closing.getTradeReview(matchedData(req)["id"]));
};
export const register = async (req: Request, res: Response) => {
  const { id, price, paymentMethod, paymentReference } = matchedData(req);
  res.json(await closing.registerTrade(id, req.auth!.userId, { price, paymentMethod, paymentReference }));
};
// GET /trades/:id/contract -> application/pdf
export const downloadContract = async (req: Request, res: Response) => {
  const { stream, fileName } = await getContractPdf(matchedData(req)["id"]);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
  res.setHeader("Cache-Control", "private, no-store");
  await pipeline(stream, res);
};
export const regenerate = async (req: Request, res: Response) => {
  res.json(await regenerateContract(matchedData(req)["id"], req.auth!.userId));
};
export const cancel = async (req: Request, res: Response) => {
  const { id, reason } = matchedData(req);
  res.json(await closing.cancelTrade(id, req.auth!.userId, reason));
};
export const approve = async (req: Request, res: Response) => {
  const { id, salePrice = null } = matchedData(req);
  res.json(await closing.approveTrade(id, req.auth!.userId, salePrice));
};
export const reject = async (req: Request, res: Response) => {
  const { id, reason } = matchedData(req);
  res.json(await closing.rejectTrade(id, req.auth!.userId, reason));
};
export const returnToEmployee = async (req: Request, res: Response) => {
  const { id, comments } = matchedData(req);
  res.json(await closing.returnTrade(id, req.auth!.userId, comments));
};
export const inspection = async (req: Request, res: Response) => {
  const { id, faults = null, damage = null, observations = null, ...rest } = matchedData(req);
  res.status(201).json(await closing.recordInspection(id, req.auth!.userId, { ...rest, faults, damage, observations } as Parameters<typeof closing.recordInspection>[2]));
};
export const documents = async (req: Request, res: Response) => {
  const { id, documentType, status } = matchedData(req);
  res.json(await closing.setDocumentStatus(id, req.auth!.userId, documentType, status));
};
export const completeAppointment = async (req: Request, res: Response) => {
  res.json(await closing.completeAppointment(matchedData(req)["id"], req.auth!.userId));
};
