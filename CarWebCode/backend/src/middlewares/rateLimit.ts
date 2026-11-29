import { rateLimit, type Options } from "express-rate-limit";

/**
 * Limits how many requests one IP can send to the public routes that reserve cars or
 * create records (purchase requests and sale offers): by default 10 POST every 15 minutes.
 * Without it a script could reserve the whole catalog. Skipped while the tests run
 * (they send many requests from the same address); its own test passes `skip: () => false`.
 */
export function createPublicWriteLimiter(options: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests from this device, please try again in a few minutes." },
    skip: (req) => req.method !== "POST" || process.env["NODE_ENV"] === "test",
    ...options,
  });
}
