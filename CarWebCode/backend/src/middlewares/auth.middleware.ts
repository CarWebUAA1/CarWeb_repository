import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: number; role: string };
    }
  }
}

/** Reads the session from `Authorization: Bearer <token>` (set by the login). */
export function authenticateToken(req: Request, res: Response, next: NextFunction): void {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  const secret = process.env["JWT_SECRET"];
  if (!token || !secret) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  try {
    const decoded = jwt.verify(token, secret);
    if (typeof decoded === "string" || !decoded.sub || typeof decoded.role !== "string") throw new Error("invalid token");
    req.auth = { userId: Number(decoded.sub), role: decoded.role.toLowerCase() };
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token" });
  }
}

function requireRole(roles: string[], message: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!roles.includes(req.auth?.role ?? "")) {
      res.status(403).json({ message });
      return;
    }
    next();
  };
}

/** Logged-in employees and managers (managers can do every employee task). */
export const staffOnly = [authenticateToken, requireRole(["employee", "manager"], "Access denied. Employee or manager role required.")];
export const managerOnly = [authenticateToken, requireRole(["manager"], "Access denied. Manager role required.")];
