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

/**
 * Limits failed logins per IP: 10 every 15 minutes. Successful logins do not count, so a
 * staff member who types the password right is never blocked by it. It complements the
 * per-account lockout of loginUser (3 failures -> 15 minutes), which stops an attacker
 * who changes IP, while this one stops an attacker who tries many accounts from one IP.
 * Answers `{ message }` because that is what the login page shows.
 */
export function createLoginLimiter(options: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { ok: false, message: "Too many failed login attempts from this device. Try again in 15 minutes." },
    skip: () => process.env["NODE_ENV"] === "test",
    ...options,
  });
}
