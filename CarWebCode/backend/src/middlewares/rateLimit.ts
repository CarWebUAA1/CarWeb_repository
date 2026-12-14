import { rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const skipInTests = () => process.env["NODE_ENV"] === "test";

/**
 * Public routes that reserve cars or create records (purchase requests and sale offers):
 * 10 POST every 15 minutes per IP. Without it a script could reserve the whole catalog.
 */
export const publicWriteLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests from this device, please try again in a few minutes." },
  skip: (req) => req.method !== "POST" || skipInTests(),
});

/**
 * Failed logins per IP: 10 every 15 minutes (successful logins do not count). It complements
 * the per-account lockout of the login (3 failures -> 15 minutes).
 */
export const loginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { ok: false, message: "Too many failed login attempts from this device. Try again in 15 minutes." },
  skip: skipInTests,
});
