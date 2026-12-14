import type { Request, Response } from "express";
import { matchedData } from "express-validator";
import * as testDrives from "../services/testDrive.service.js";

// POST /test-drives  { appointmentId, carId, scheduleStart, scheduleEnd }
// The accompanying employee is the logged-in staff member, never the body.
export const schedule = async (req: Request, res: Response) => {
  const { appointmentId, carId, scheduleStart, scheduleEnd } = matchedData(req);
  res.status(201).json(await testDrives.scheduleTestDrive({ appointmentId, carId, scheduleStart, scheduleEnd, employeeId: req.auth!.userId }));
};
export const listUpcoming = async (_req: Request, res: Response) => {
  res.json(await testDrives.listUpcomingTestDrives());
};
export const listPendingAppointments = async (_req: Request, res: Response) => {
  res.json(await testDrives.listPendingTestDriveAppointments());
};
