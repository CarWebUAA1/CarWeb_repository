import type { PricingRepository } from "../repositories/pricing.repository.js";
import { logEvent } from "../utils/logger.js";
import { enqueueMail } from "./mailer.js";

export interface MissingPriceCar {
  carId?: number;
  brand: string;
  model: string;
  year: number;
}

export const ALERT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * US-11: when a price cannot be calculated (the car has no base price, or there are no
 * similar cars to compare a customer's car with), every Manager gets an email and a notification.
 * The same car (or the same brand, model and year) is reported at most once every 24 hours.
 */
export class ManagerAlertService {
  private readonly lastSent = new Map<string, number>();

  constructor(
    private readonly repository: Pick<PricingRepository, "managers" | "notifyStaff">,
    private readonly now: () => number = Date.now,
  ) {}

  async notifyMissingPrice(car: MissingPriceCar): Promise<boolean> {
    const key = car.carId
      ? `car:${car.carId}`
      : `model:${car.brand.trim().toLowerCase()}|${car.model.trim().toLowerCase()}|${car.year}`;
    const last = this.lastSent.get(key);
    if (last !== undefined && this.now() - last < ALERT_COOLDOWN_MS) return false;
    this.lastSent.set(key, this.now());

    const what = `${car.brand} ${car.model} ${car.year}${car.carId ? ` (car ${car.carId})` : ""}`;
    const reason = car.carId ? "it has no base price" : "there are no cars of the same brand, model and year with a base price";
    try {
      const managers = await this.repository.managers();
      for (const manager of managers) {
        enqueueMail({
          to: manager.email,
          subject: `Price not available: ${what}`,
          text: `Hello ${manager.name},\n\nA customer could not see the price of the ${what} because ${reason}.\nPlease set a base price so the system can calculate it.\n\nCarWeb`,
        });
      }
      await this.repository.notifyStaff(managers.map((m) => m.staffId), `Price not available for ${what}: ${reason}`);
      logEvent("price.missing_base_price", { carId: car.carId ?? null, year: car.year, managers: managers.length });
      return true;
    } catch (error) {
      // The customer already gets a 422; a failed alert must not turn it into a 500.
      logEvent("price.alert_failed", { carId: car.carId ?? null, error: String(error) });
      return false;
    }
  }
}
