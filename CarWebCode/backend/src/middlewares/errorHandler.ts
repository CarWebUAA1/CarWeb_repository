import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../errors/HttpError.js";

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: "Route not found" });
}

/** Errors that Express' own middleware (for example the JSON parser) marks as safe to show. */
function clientError(err: unknown): { status: number; message: string } | null {
  if (typeof err !== "object" || err === null) return null;
  const { status, expose, type } = err as { status?: unknown; expose?: unknown; type?: unknown };
  if (typeof status !== "number" || status < 400 || status >= 500 || expose !== true) return null;
  if (type === "entity.too.large") return { status, message: "The request is too large" };
  if (type === "entity.parse.failed") return { status, message: "The request body is not valid JSON" };
  return { status, message: "The request could not be processed" };
}

// Express recognizes an error handler by its 4 parameters, so `_next` must stay.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ ...err.details, error: err.message });
    return;
  }
  const known = clientError(err);
  if (known) {
    res.status(known.status).json({ error: known.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
