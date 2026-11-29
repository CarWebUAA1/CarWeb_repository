import type { ReleasedReservation, TradeRepository } from "../repositories/trade.repository.js";
import { enqueueMail } from "../services/mailer.js";
import { logEvent } from "../utils/logger.js";

export const RESERVATION_CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * One run: releases the purchase reservations whose 72 hours are over (see
 * MySqlTradeRepository.releaseExpiredReservations for the rules), then tells the customer
 * and the responsible employee and logs each one. Exported so the tests can call it directly.
 * Running it twice in a row changes nothing the second time.
 */
export async function releaseExpiredReservations(repository: TradeRepository): Promise<ReleasedReservation[]> {
  const released = await repository.releaseExpiredReservations();

  // After every commit: the emails never undo a release.
  for (const r of released) {
    enqueueMail({
      to: r.clientEmail,
      subject: `Your reservation ${r.tradeId} expired`,
      text: `Hello,\n\nThe 72 hours of your reservation ${r.tradeId} are over, so we cancelled it and its appointment. You can request the car again from the catalog if it is still available.\n\nCarWeb`,
    });
    enqueueMail({
      to: r.employeeEmail,
      subject: `Reservation ${r.tradeId} expired`,
      text: `Hello,\n\nReservation ${r.tradeId} expired after 72 hours and was cancelled.${r.carId ? ` Car ${r.carId} is back in the catalog.` : ""}\n\nCarWeb`,
    });
    logEvent("trade.reservation_expired", {
      appointmentId: r.appointmentId,
      tradeId: r.tradeId,
      carId: r.carId,
      sparePartId: r.sparePartId,
      price: r.price,
    });
  }
  return released;
}

/**
 * Releases trade reservations older than 72 hours (trades.reserved_until).
 *
 * Runs in the backend instead of a MySQL EVENT so it does not depend on the server's
 * event_scheduler setting and the logic stays in the code, covered by tests.
 *
 * Runs once right away and then every `intervalMs`. Returns a function that stops it.
 */
export function startReservationExpiryJob(
  repository: TradeRepository,
  intervalMs = RESERVATION_CHECK_INTERVAL_MS,
  logger: Pick<Console, "log" | "error"> = console,
): () => void {
  let running = false;

  const run = async () => {
    if (running) return; // never overlap two runs
    running = true;
    try {
      const released = await releaseExpiredReservations(repository);
      if (released.length > 0) {
        logger.log(
          `[reservations] released ${released.length} expired reservation(s): trades ${released.map((r) => r.tradeId).join(", ")}`,
        );
      }
    } catch (error) {
      logger.error("[reservations] could not release expired reservations:", error);
    } finally {
      running = false;
    }
  };

  void run();
  const timer = setInterval(() => void run(), intervalMs);
  timer.unref(); // the job alone must not keep the process alive
  return () => clearInterval(timer);
}
