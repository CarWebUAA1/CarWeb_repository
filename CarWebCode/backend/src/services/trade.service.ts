import type { Pool } from "mysql2/promise";
import { ConflictError, NotFoundError } from "../errors/HttpError.js";
import { cancelLinkedTrade, type MySqlTradeRepository, type TradeDetails } from "../repositories/trade.repository.js";
import { logEvent } from "../utils/logger.js";
import { hashManageToken } from "../utils/manageToken.js";
import { withTransaction } from "../utils/transaction.js";
import { enqueueMail } from "./mailer.js";
import { PRICING } from "../config/pricing.js";
import type { PriceBreakdown, PriceLine } from "./pricing.engine.js";

export const CANCELLED_BY_CLIENT = "Cancelled by the customer";

/** What the customer sees of their request (no contact data, no other trades). */
export interface CustomerRequestView {
  tradeId: number;
  tradeType: string;
  status: string;
  paymentMethod: string | null;
  reservedUntil: string | null;
  price: number | null;
  estimatedPrice: number | null;
  listingPrice: number | null;
  car: { brand: string; model: string; year: number; photos: string[] };
  appointment: { appointmentId: number; appointmentType: string; appointmentDatetime: string; status: string };
  breakdown: PriceBreakdown | null;
  documents: TradeDetails["documents"];
  canCancel: boolean;
}

/**
 * The saved breakdown (price_breakdowns keeps only totals) in the same shape the quote
 * returns, so the frontend shows both with the same component.
 */
export function savedBreakdown(details: TradeDetails): PriceBreakdown | null {
  const b = details.breakdown;
  if (!b) return null;
  const line = (concept: string, amount: number): PriceLine[] => (amount === 0 ? [] : [{ concept, amount }]);
  return {
    basePrice: b.basePrice,
    adjustments: [...line("Mileage adjustment", b.mileageAdjustment), ...line("Tires and damage", b.damageAdjustment)],
    charges: line("Charges", b.charges),
    discounts: line("Discounts", b.discounts),
    mileageAdjustment: b.mileageAdjustment,
    damageAdjustment: b.damageAdjustment,
    totalCharges: b.charges,
    totalDiscounts: b.discounts,
    finalPrice: b.finalPrice,
    // A sale is an estimate until the inspection sets its price (flow 5).
    isEstimate: details.tradeType === "Sale" && details.price === null,
    currency: PRICING.currency,
  };
}

type Trades = Pick<MySqlTradeRepository, "findTradeDetails" | "findTradeByAppointment" | "notifyStaff" | "insertAppointmentLog">;

/** Requests seen from the customer's link (US-09, US-10, US-11) and from the staff side. */
export class TradeService {
  constructor(
    private readonly pool: Pool,
    private readonly trades: Trades,
  ) {}

  /** GET /trades/:id: everything, including the customer's contact data (staff only). */
  async getForStaff(tradeId: number): Promise<TradeDetails & { priceBreakdown: PriceBreakdown | null }> {
    const details = await this.trades.findTradeDetails(tradeId);
    if (!details) throw new NotFoundError("Trade not found");
    return { ...details, priceBreakdown: savedBreakdown(details) };
  }

  /** The request created from the customer's appointment. A wrong id or token gives the same 404. */
  async getForCustomer(appointmentId: number, token: string): Promise<CustomerRequestView> {
    const details = await this.trades.findTradeByAppointment(appointmentId, hashManageToken(token));
    if (!details) throw new NotFoundError("Request not found");
    return {
      tradeId: details.tradeId,
      tradeType: details.tradeType,
      status: details.status,
      paymentMethod: details.paymentMethod,
      reservedUntil: details.reservedUntil,
      price: details.price,
      estimatedPrice: details.estimatedPrice,
      listingPrice: details.listingPrice,
      car: { brand: details.car.brand, model: details.car.model, year: details.car.year, photos: details.car.photos },
      appointment: {
        appointmentId: details.appointment.appointmentId,
        appointmentType: details.appointment.appointmentType,
        appointmentDatetime: details.appointment.appointmentDatetime,
        status: details.appointment.status,
      },
      breakdown: savedBreakdown(details),
      documents: details.documents,
      canCancel: details.isActive && details.status === "In progress",
    };
  }

  /** The customer cancels their request: the trade, its appointment and (for a purchase) the reservation. */
  async cancelByCustomer(appointmentId: number, token: string): Promise<{ tradeId: number; status: string; carReleased: boolean }> {
    const details = await this.trades.findTradeByAppointment(appointmentId, hashManageToken(token));
    if (!details) throw new NotFoundError("Request not found");
    if (!details.isActive || details.status !== "In progress") {
      throw new ConflictError(`A request with status ${details.status} cannot be cancelled.`);
    }

    const cancelled = await withTransaction(this.pool, async (conn) => {
      const linked = await cancelLinkedTrade(conn, appointmentId);
      // Someone (the 72-hour job, the staff) got there first.
      if (!linked || linked.tradeId !== details.tradeId) {
        throw new ConflictError("This request is no longer in progress.");
      }
      await conn.execute(
        "UPDATE appointments SET status = 'Cancelled', cancel_reason = ? WHERE appointment_id = ? AND status IN ('Pending', 'Confirmed')",
        [CANCELLED_BY_CLIENT, appointmentId],
      );
      await this.trades.insertAppointmentLog(conn, details.appointment.clientEmail, appointmentId, details.appointment.appointmentDatetime);
      await this.trades.notifyStaff(conn, details.employeeId, `Request ${details.tradeId} was cancelled by the customer`);
      return linked;
    });

    const carName = `${details.car.brand} ${details.car.model} ${details.car.year}`;
    enqueueMail({
      to: details.appointment.clientEmail,
      subject: `Your request for the ${carName} was cancelled`,
      text: `Hello ${details.appointment.clientName},\n\nWe cancelled your request ${details.tradeId} and its appointment on ${details.appointment.appointmentDatetime}, as you asked.\n\nCarWeb`,
    });
    enqueueMail({
      to: details.employeeEmail,
      subject: `Request ${details.tradeId} cancelled by the customer`,
      text: `Hello ${details.employeeName},\n\nThe customer cancelled request ${details.tradeId} (${carName}).${cancelled.carReleased ? " The car is back in the catalog." : ""}\n\nCarWeb`,
    });
    logEvent("trade.cancelled_by_client", {
      appointmentId,
      tradeId: details.tradeId,
      carId: details.car.carId,
      price: details.price ?? details.estimatedPrice,
    });

    return { tradeId: details.tradeId, status: "Cancelled", carReleased: cancelled.carReleased };
  }
}
