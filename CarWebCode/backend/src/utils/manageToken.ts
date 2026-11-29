import { createHash, randomBytes } from "node:crypto";

/** SHA-256 (hex) of a "manage your appointment" token: the only form the database keeps. */
export function hashManageToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Token of the link the customer receives to manage their appointment (and the request
 * created with it). The token goes to the customer once; the database stores only its hash.
 */
export function createManageToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("hex");
  return { token, hash: hashManageToken(token) };
}

/** Link of the "manage your appointment" page in the frontend. */
export function manageLink(appointmentId: number, token: string): string {
  const base = (process.env["FRONTEND_URL"] ?? "http://localhost:4200").replace(/\/+$/, "");
  return `${base}/appointments/${appointmentId}/manage?token=${encodeURIComponent(token)}`;
}
