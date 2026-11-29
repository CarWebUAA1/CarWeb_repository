import type { Pool, PoolConnection } from "mysql2/promise";
import { NotFoundError } from "../errors/HttpError.js";
import type { PricingRepository } from "../repositories/pricing.repository.js";
import { withTransaction } from "../utils/transaction.js";
import type { ManagerAlertService } from "./managerAlert.service.js";
import {
  calculatePrice,
  PriceNotAvailableError,
  type PaymentMethod,
  type PriceBreakdown,
  type PriceInput,
  type TireCondition,
} from "./pricing.engine.js";

/** Data of a car offered by a customer that the estimate needs. */
export interface OfferedCar {
  brand: string;
  model: string;
  year: number;
  mileage: number;
  tireCondition?: TireCondition | null;
}

/**
 * US-11 See the price breakdown. The math lives in pricing.engine (pure);
 * this service reads what it needs from the database and saves the result.
 */
export class PricingService {
  constructor(
    private readonly repository: PricingRepository,
    private readonly alerts: Pick<ManagerAlertService, "notifyMissingPrice">,
    private readonly pool: Pool,
    private readonly currentYear: () => number = () => new Date().getFullYear(),
  ) {}

  /** The pure calculation, exposed for the callers that already have every value. */
  calculate(input: PriceInput): PriceBreakdown {
    return calculatePrice(input);
  }

  /**
   * Price of an Available car of the catalog for the chosen payment method. Nothing is saved.
   * Pass `conn` to read the car inside a transaction.
   */
  async quoteCar(carId: number, paymentMethod: PaymentMethod, conn?: PoolConnection): Promise<PriceBreakdown> {
    const car = await this.repository.findCarForQuote(carId, conn);
    if (!car || car.status !== "Available") {
      throw new NotFoundError("Car not found or not available");
    }
    try {
      return calculatePrice({
        tradeType: "Purchase",
        basePrice: car.basePrice,
        year: car.year,
        mileage: car.mileage,
        tireCondition: car.tireCondition,
        damageAmount: 0,
        paymentMethod,
        currentYear: this.currentYear(),
      });
    } catch (error) {
      if (error instanceof PriceNotAvailableError) {
        await this.alerts.notifyMissingPrice({ carId: car.carId, brand: car.brand, model: car.model, year: car.year });
      }
      throw error;
    }
  }

  /** Estimate for a car a customer wants to sell (D5). Nothing is saved. */
  async estimateOffer(car: OfferedCar): Promise<PriceBreakdown> {
    const basePrice = await this.repository.referenceBasePrice(car.brand, car.model, car.year);
    try {
      return calculatePrice({
        tradeType: "Sale",
        basePrice,
        year: car.year,
        mileage: car.mileage,
        tireCondition: car.tireCondition ?? null,
        damageAmount: 0,
        paymentMethod: null,
        currentYear: this.currentYear(),
      });
    } catch (error) {
      if (error instanceof PriceNotAvailableError) {
        await this.alerts.notifyMissingPrice({ brand: car.brand, model: car.model, year: car.year });
      }
      throw error;
    }
  }

  /** Saves (or replaces) the breakdown of a trade inside the caller's transaction. */
  async saveBreakdown(tradeId: number, breakdown: PriceBreakdown, conn: PoolConnection): Promise<void> {
    await this.repository.saveBreakdown(conn, tradeId, breakdown);
  }

  /**
   * Flow 5 (inspection) will call this: recalculates the trade with the damage found and the
   * tire condition, replaces its breakdown and updates the trade's price. No endpoint uses it yet.
   */
  async recalculateForTrade(
    tradeId: number,
    damageAmount: number,
    tireCondition: TireCondition | null,
  ): Promise<PriceBreakdown> {
    return withTransaction(this.pool, async (conn) => {
      const trade = await this.repository.findTradeForRecalc(tradeId, conn);
      if (!trade) throw new NotFoundError("Trade not found");

      const breakdown = calculatePrice({
        tradeType: trade.tradeType,
        basePrice: trade.basePrice,
        year: trade.year,
        mileage: trade.mileage,
        tireCondition,
        damageAmount,
        paymentMethod: trade.paymentMethod,
        currentYear: this.currentYear(),
      });
      await this.repository.saveBreakdown(conn, tradeId, breakdown);
      await this.repository.updateTradePrice(conn, tradeId, breakdown.finalPrice);
      return breakdown;
    });
  }
}
