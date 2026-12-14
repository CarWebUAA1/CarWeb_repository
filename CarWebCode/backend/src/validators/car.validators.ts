import { body, query } from "express-validator";
import { validate } from "../middlewares/validate.js";
import { CAR_STATUSES, CONDITIONS, FUEL_TYPES, TRANSMISSIONS } from "../models/car.model.js";
import { amount, idParam, oneOf, optionalText, page, requiredText } from "./common.js";

/** 17 letters and numbers, without I, O or Q. */
export const vin = body("vin").isString().trim().toUpperCase().matches(/^[A-HJ-NPR-Z0-9]{17}$/)
  .withMessage("vin must have 17 letters and numbers (without I, O or Q)");

/** What a customer's car offer and an inventory car have in common. */
export const carFields = [
  requiredText("brand"),
  requiredText("model"),
  body("year").isInt().withMessage("year must be a whole number").toInt(),
  body("mileage").isInt({ min: 0 }).withMessage("mileage must be a whole number of 0 or more").toInt(),
  oneOf("fuelType", FUEL_TYPES),
  oneOf("transmission", TRANSMISSIONS),
  requiredText("color"),
];

export const catalogRules = [page, optionalText("search", query("search")), optionalText("brand", query("brand")), optionalText("model", query("model")), validate];
export const carIdRules = [idParam(), validate];

export const inventoryListRules = [query("includeOutOfStock").optional().isBoolean().toBoolean(), validate];

const inventoryCar = [
  vin,
  optionalText("plates").toUpperCase(),
  ...carFields,
  optionalText("version"),
  optionalText("series"),
  oneOf("tireCondition", CONDITIONS, body("tireCondition").optional({ values: "falsy" })),
  optionalText("serviceHistory"),
  amount("purchasePrice"),
  amount("basePrice", body("basePrice").optional({ values: "null" })),
  amount("salePrice"),
  body("testDriveAuthorized").optional().isBoolean({ strict: true }).withMessage("testDriveAuthorized must be true or false"),
  oneOf("status", CAR_STATUSES, body("status").optional()),
  body("confirmLowerSalePrice").optional().isBoolean({ strict: true }),
];
export const createCarRules = [...inventoryCar, validate];
export const updateCarRules = [idParam(), ...inventoryCar, validate];
export const updatePriceRules = [idParam(), amount("salePrice"), body("confirmLowerSalePrice").optional().isBoolean({ strict: true }), validate];
