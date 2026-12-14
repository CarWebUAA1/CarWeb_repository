import type { Request, Response } from "express";
import { listTable } from "../services/managerData.service.js";

export const list = async (req: Request, res: Response) => {
  res.json(await listTable(String(req.params["table"])));
};
