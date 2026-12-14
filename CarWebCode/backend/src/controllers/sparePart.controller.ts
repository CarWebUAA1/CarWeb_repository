import type { Request, Response } from "express";
import { matchedData } from "express-validator";
import * as spareParts from "../services/sparePart.service.js";

export const list = async (req: Request, res: Response) => {
  const { page = 1, search } = matchedData(req);
  res.json(await spareParts.listSpareParts(page, search));
};
export const getById = async (req: Request, res: Response) => {
  res.json(await spareParts.getSparePart(matchedData(req)["id"]));
};
export const create = async (req: Request, res: Response) => {
  const { carId = null, brand, model, price } = matchedData(req);
  res.status(201).json({ message: "Spare part registered successfully", data: await spareParts.createSparePart({ carId, brand, model, price }) });
};
export const createStockMovement = async (req: Request, res: Response) => {
  const { id, movementType, reason } = matchedData(req);
  const role = req.auth!.role === "manager" ? "Manager" : "Employee";
  res.status(201).json({
    message: "Stock movement recorded successfully",
    data: await spareParts.createStockMovement(id, req.auth!.userId, role, { movementType, reason }),
  });
};
