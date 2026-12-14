import { releaseExpiredReservations } from "../services/trade.service.js";

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Releases trade reservations older than 72 hours (trades.reserved_until): once right away
 * and then every 5 minutes. Runs in the backend instead of a MySQL EVENT so it does not
 * depend on the server's event_scheduler setting.
 */
export function startReservationExpiryJob(): void {
  let running = false;
  const run = async () => {
    if (running) return; // never overlap two runs
    running = true;
    try {
      const released = await releaseExpiredReservations();
      if (released.length > 0) console.log(`[reservations] released expired reservation(s): trades ${released.join(", ")}`);
    } catch (error) {
      console.error("[reservations] could not release expired reservations:", error);
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(() => void run(), CHECK_INTERVAL_MS).unref(); // the job alone must not keep the process alive
}
