import type { Request, Response } from "express";
import { BadRequestError } from "../errors/HttpError.js";
import type { TradeService } from "../services/trade.service.js";
import { parseId } from "../validators/appointment.js";

function readToken(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new BadRequestError("token is required");
  return value.trim();
}

export class TradeController {
  constructor(private readonly service: TradeService) {}

  // GET /trades/:id (Employee, Manager): the trade with its breakdown and the customer's data.
  getById = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.service.getForStaff(parseId(req.params["id"], "trade id")));
  };

  // GET /appointments/:id/request
  // Header X-Manage-Token: the token of the customer's link (kept out of the URL so it is not logged).
  getRequest = async (req: Request, res: Response): Promise<void> => {
    const appointmentId = parseId(req.params["id"], "appointment id");
    res.status(200).json(await this.service.getForCustomer(appointmentId, readToken(req.get("X-Manage-Token"))));
  };

  // PATCH /appointments/:id/request/cancel
  // Body: { "token": "token of the customer's link", "confirm": true }
  cancelRequest = async (req: Request, res: Response): Promise<void> => {
    const appointmentId = parseId(req.params["id"], "appointment id");
    const { token, confirm } = (req.body ?? {}) as Record<string, unknown>;
    const cleanToken = readToken(token);
    if (confirm !== true) throw new BadRequestError("The cancellation must be confirmed");
    res.status(200).json(await this.service.cancelByCustomer(appointmentId, cleanToken));
  };
}
