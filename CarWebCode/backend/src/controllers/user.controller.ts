import type { Request, Response } from "express";
import { matchedData } from "express-validator";
import * as users from "../services/user.service.js";

export const login = async (req: Request, res: Response) => {
  const { email, password } = matchedData(req);
  res.json(await users.login(email, password));
};
export const listStaff = async (req: Request, res: Response) => {
  res.json(await users.listStaff(matchedData(req)["search"]));
};
export const registerStaff = async (req: Request, res: Response) => {
  res.status(201).json(await users.registerStaff(matchedData(req) as users.StaffInput));
};
export const updateStaff = async (req: Request, res: Response) => {
  const { id, ...staff } = matchedData(req);
  await users.updateStaff(id, staff as users.StaffInput, "Email is already in use or the role cannot change while the staff member has related records.");
  res.json({ message: "Staff details updated." });
};
export const deleteStaff = async (req: Request, res: Response) => {
  await users.deleteStaff(matchedData(req)["id"], req.auth!.userId);
  res.json({ message: "Staff account deactivated." });
};
export const getOwnProfile = async (req: Request, res: Response) => {
  res.json(await users.getStaff(req.auth!.userId));
};
export const updateOwnProfile = async (req: Request, res: Response) => {
  await users.updateStaff(req.auth!.userId, matchedData(req) as users.StaffInput, "That email is already in use.");
  res.json({ message: "Your profile was updated." });
};
