import type { Request, Response } from "express";
import { matchedData } from "express-validator";
import * as appointments from "../services/appointment.service.js";

export const createAppointment = async (req: Request, res: Response) => {
  const { carId = null, ...input } = matchedData(req);
  const data = await appointments.createAppointment({ ...input, carId } as Parameters<typeof appointments.createAppointment>[0]);
  res.status(201).json({ ok: true, message: "Appointment request created successfully.", data });
};

// Staff
export const listAppointments = async (_req: Request, res: Response) => {
  res.json({ ok: true, data: await appointments.listAppointments() });
};
export const updateStatus = async (req: Request, res: Response) => {
  const { id, status, reason } = matchedData(req);
  await appointments.updateAppointmentStatus(id, status, req.auth!.userId, reason);
  res.json({ ok: true, message: "Appointment status updated successfully." });
};
export const reschedule = async (req: Request, res: Response) => {
  const { id, appointmentDatetime } = matchedData(req);
  await appointments.rescheduleAppointment(id, appointmentDatetime);
  res.json({ ok: true, message: "Appointment rescheduled successfully." });
};

// Customer: the token of the manage link goes in the X-Manage-Token header (kept out of the URL) or the body.
export const getManaged = async (req: Request, res: Response) => {
  res.json(await appointments.getManagedAppointment(matchedData(req)["id"], String(req.get("X-Manage-Token")).trim()));
};
export const modify = async (req: Request, res: Response) => {
  const { id, token, newDatetime } = matchedData(req);
  res.json(await appointments.modifyAppointment(id, token, newDatetime));
};
export const cancel = async (req: Request, res: Response) => {
  const { id, token, reason = null } = matchedData(req);
  res.json(await appointments.cancelAppointment(id, token, reason));
};
