import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../errors/HttpError.js";

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ message: "Route not found" });
}

/** Errors that are the client's fault: invalid JSON, too large a body, a value the database refuses. */
function clientError(err: unknown): { status: number; message: string } | null {
  if (typeof err !== "object" || err === null) return null;
  const { status, expose, type, code } = err as Record<string, unknown>;
  if (type === "entity.too.large") return { status: 413, message: "The request is too large" };
  if (type === "entity.parse.failed") return { status: 400, message: "The request body is not valid JSON" };
  if (["ER_DATA_TOO_LONG", "ER_CHECK_CONSTRAINT_VIOLATED", "ER_WARN_DATA_OUT_OF_RANGE", "ER_TRUNCATED_WRONG_VALUE"].includes(String(code))) {
    return { status: 400, message: "A value is too long or not valid" };
  }
  if (typeof status === "number" && status >= 400 && status < 500 && expose === true) {
    return { status, message: "The request could not be processed" };
  }
  return null;
}

// Express recognizes an error handler by its 4 parameters, so `_next` must stay.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ ...err.details, message: err.message });
    return;
  }
  const known = clientError(err);
  if (known) {
    res.status(known.status).json({ message: known.message });
    return;
  }
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
}
