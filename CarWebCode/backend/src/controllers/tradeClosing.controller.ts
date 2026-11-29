import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { HttpError } from "../errors/HttpError.js";
import type { ContractService } from "../services/contract.service.js";
import type { TradeClosingService } from "../services/tradeClosing.service.js";
import { parseId } from "../validators/appointment.js";
import {
  parseApprove,
  parseDocumentStatus,
  parseInspection,
  parseReason,
  parseRegister,
  parseTradeFilter,
} from "../validators/tradeClosing.js";

/** The staff member of the session (set by authenticateToken). */
function staffId(req: Request): number {
  const id = Number(req.auth?.userId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(401, "Invalid authentication");
  return id;
}

const tradeId = (req: Request) => parseId(req.params["id"], "trade id");

/** Flow 6 for the staff: the role is checked by the routes, the status by the service. */
export class TradeClosingController {
  constructor(
    private readonly service: TradeClosingService,
    private readonly contracts: ContractService,
  ) {}

  // GET /trades?status=Pending%20approval&assignedToMe=true
  list = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.service.list(parseTradeFilter(req.query as Record<string, unknown>), staffId(req)));
  };

  // GET /trades/:id: customer, car, trade, breakdown, inspection, documents, contract, receipt, checklist.
  getReview = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.service.getReview(tradeId(req)));
  };

  // POST /trades/:id/register  { price, paymentMethod, paymentReference }
  register = async (req: Request, res: Response): Promise<void> => {
    const id = tradeId(req);
    res.status(200).json(await this.service.register(id, staffId(req), parseRegister(req.body)));
  };

  // GET /trades/:id/contract -> application/pdf
  downloadContract = async (req: Request, res: Response): Promise<void> => {
    const { stream, fileName } = await this.contracts.getPdf(tradeId(req));
    res.status(200);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
    res.setHeader("Cache-Control", "private, no-store");
    await pipeline(stream, res);
  };

  // POST /trades/:id/contract: generate again, same number.
  regenerateContract = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.contracts.regenerate(tradeId(req), staffId(req)));
  };

  // POST /trades/:id/cancel  { reason }
  cancel = async (req: Request, res: Response): Promise<void> => {
    const id = tradeId(req);
    res.status(200).json(await this.service.cancelByStaff(id, staffId(req), parseReason(req.body, "reason")));
  };

  // POST /trades/:id/approve  { salePrice? }  (Manager)
  approve = async (req: Request, res: Response): Promise<void> => {
    const id = tradeId(req);
    res.status(200).json(await this.service.approve(id, staffId(req), parseApprove(req.body)));
  };

  // POST /trades/:id/reject  { reason }  (Manager)
  reject = async (req: Request, res: Response): Promise<void> => {
    const id = tradeId(req);
    res.status(200).json(await this.service.reject(id, staffId(req), parseReason(req.body, "reason")));
  };

  // POST /trades/:id/return  { comments }  (Manager)
  returnToEmployee = async (req: Request, res: Response): Promise<void> => {
    const id = tradeId(req);
    res.status(200).json(await this.service.returnToEmployee(id, staffId(req), parseReason(req.body, "comments")));
  };

  // ------------------------------------------------------- minimal flow 5

  // POST /trades/:id/inspection
  recordInspection = async (req: Request, res: Response): Promise<void> => {
    const id = tradeId(req);
    res.status(201).json(await this.service.recordInspection(id, staffId(req), parseInspection(req.body)));
  };

  // PATCH /trades/:id/documents  { documentType, status }
  setDocumentStatus = async (req: Request, res: Response): Promise<void> => {
    const id = tradeId(req);
    const { documentType, status } = parseDocumentStatus(req.body);
    res.status(200).json(await this.service.setDocumentStatus(id, staffId(req), documentType, status));
  };

  // PATCH /trades/:id/appointment/complete
  completeAppointment = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.service.completeAppointment(tradeId(req), staffId(req)));
  };
}
