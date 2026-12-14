import { query } from "express-validator";
import { validate } from "../middlewares/validate.js";
import { MOVEMENT_REASONS, MOVEMENT_TYPES } from "../models/sparePart.model.js";
import { amount, id, idParam, oneOf, optionalText, page, requiredText } from "./common.js";

export const listSparePartsRules = [page, optionalText("search", query("search")), validate];
export const sparePartIdRules = [idParam(), validate];
export const createSparePartRules = [
  requiredText("brand"),
  requiredText("model"),
  amount("price"),
  id("carId").optional({ values: "falsy" }),
  validate,
];
export const stockMovementRules = [idParam(), oneOf("movementType", MOVEMENT_TYPES), oneOf("reason", MOVEMENT_REASONS), validate];

