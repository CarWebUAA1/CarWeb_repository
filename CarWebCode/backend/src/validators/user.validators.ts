import { body, query } from "express-validator";
import { validate } from "../middlewares/validate.js";
import { email, idParam, optionalText, phone, requiredText } from "./common.js";

const STAFF_ROLES = ["employee", "manager"];
const newPassword = body("password").isString().isLength({ min: 8 }).withMessage("The password must have at least 8 characters.");
const optionalPassword = body("password").optional({ values: "falsy" }).isString().isLength({ min: 8 })
  .withMessage("A new password must have at least 8 characters.");
const details = [requiredText("name"), phone("phone"), email("email")];
const role = body("role").isString().toLowerCase().isIn(STAFF_ROLES).withMessage("role must be employee or manager");

export const loginRules = [
  body("email").isString().trim().notEmpty().withMessage("Email and password are required."),
  body("password").isString().notEmpty().withMessage("Email and password are required."),
  validate,
];
export const listStaffRules = [optionalText("search", query("search")), validate];
export const registerStaffRules = [...details, role, newPassword, validate];
export const updateStaffRules = [idParam("staff id"), ...details, role, optionalPassword, validate];
export const updateOwnProfileRules = [...details, optionalPassword, validate];
export const staffIdRules = [idParam("staff id"), validate];
