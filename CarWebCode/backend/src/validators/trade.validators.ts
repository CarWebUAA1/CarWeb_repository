import { body, query } from "express-validator";
import { validate } from "../middlewares/validate.js";
import { CONDITIONS } from "../models/car.model.js";
import { DOCUMENT_STATUSES, DOCUMENT_TYPES, INSPECTION_RESULTS, MIN_SALE_PRICE, PAYMENT_METHODS, TRADE_STATUSES } from "../models/trade.model.js";
import { contact } from "./appointment.validators.js";
import { carFields, vin } from "./car.validators.js";
import { amount, appointmentDatetime, id, idParam, oneOf, optionalText, requiredText, token } from "./common.js";

const paymentMethod = (chain = body("paymentMethod")) => oneOf("paymentMethod", PAYMENT_METHODS, chain);

// Flow 4: purchase requests (US-09) and price quotes (US-11). The price is never read from the request.
export const quoteRules = [idParam("car id"), paymentMethod(query("paymentMethod")), validate];
export const slotsRules = [id("carId", query), validate];
export const purchaseRequestRules = [id("carId"), paymentMethod(), ...contact, appointmentDatetime("appointmentDatetime"), validate];

// US-10: offer my car for sale.
export const estimateRules = [...carFields, requiredText("version"), validate];
export const saleOfferRules = [
  ...carFields,
  requiredText("version"),
  vin,
  optionalText("plates").toUpperCase(),
  id("appointmentId"),
  token(),
  body("photos").isArray().withMessage("photos must be a list"),
  body("acceptEstimate").custom((value) => value === true).withMessage("The estimate must be accepted to create the sale request."),
  validate,
];
export const listingPriceRules = [
  idParam(),
  token(),
  body("listingPrice").isFloat({ min: MIN_SALE_PRICE }).withMessage(`listingPrice must be a number of at least ${MIN_SALE_PRICE}`).toFloat(),
  validate,
];

// Flow 6 (staff): closing a trade, and the minimal flow 5 it needs.
const reason = (field: string) => [idParam("trade id"), requiredText(field), validate];
export const tradeIdRules = [idParam("trade id"), validate];
export const listTradesRules = [
  oneOf("status", TRADE_STATUSES, query("status").optional()),
  query("assignedToMe").optional().isIn(["true", "false"]).withMessage("assignedToMe must be true or false"),
  validate,
];
export const registerRules = [idParam("trade id"), amount("price"), paymentMethod(), requiredText("paymentReference"), validate];
export const approveRules = [idParam("trade id"), amount("salePrice", body("salePrice").optional({ values: "null" })), validate];
export const rejectRules = reason("reason");
export const cancelTradeRules = reason("reason");
export const returnRules = reason("comments");
export const inspectionRules = [
  idParam("trade id"),
  oneOf("mechanicalCondition", CONDITIONS),
  oneOf("exteriorCondition", CONDITIONS),
  oneOf("interiorCondition", CONDITIONS),
  optionalText("faults"),
  optionalText("damage"),
  optionalText("observations"),
  oneOf("result", INSPECTION_RESULTS),
  validate,
];
export const documentRules = [idParam("trade id"), oneOf("documentType", DOCUMENT_TYPES), oneOf("status", DOCUMENT_STATUSES), validate];
