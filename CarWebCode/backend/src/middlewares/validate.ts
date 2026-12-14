import type { NextFunction, Request, Response } from "express";
import { validationResult } from "express-validator";

/** Runs after the express-validator rules of a route: answers 400 with the first error. */
export function validate(req: Request, res: Response, next: NextFunction): void {
  const errors = validationResult(req).array();
  if (errors.length > 0) {
    res.status(400).json({ message: errors[0]?.msg });
    return;
  }
  next();
}
