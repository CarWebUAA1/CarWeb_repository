import type { Pool } from "mysql2/promise";
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  UnprocessableEntityError,
} from "../errors/HttpError.js";
import { REQUIRED_DOCUMENTS, type MySqlTradeRepository } from "../repositories/trade.repository.js";
import { logEvent } from "../utils/logger.js";
import { createManageToken, manageLink } from "../utils/manageToken.js";
import { businessSlots, toSqlDatetime } from "../utils/schedule.js";
import { isDuplicateEntry, withTransaction } from "../utils/transaction.js";
import type { PurchaseRequestInput } from "../validators/purchaseRequest.js";
import { enqueueMail } from "./mailer.js";
import type { PaymentMethod, PriceBreakdown } from "./pricing.engine.js";
import type { PricingService } from "./pricing.service.js";

/** D7: a customer (one email) can have at most this many active trades. */
export const MAX_ACTIVE_TRADES_PER_CLIENT = 3;
export const RESERVATION_HOURS = 72;

export const MSG_CAR_TAKEN = "This car was just reserved by someone else.";
export const MSG_SLOT_TAKEN = "That time is no longer available, please choose another one.";

export interface PurchaseRequestResult {
  tradeId: number;
  appointmentId: number;
  status: string;
  reservedUntil: string;
  appointmentDatetime: string;
  paymentMethod: PaymentMethod;
  car: { carId: number; brand: string; model: string; year: number };
  breakdown: PriceBreakdown;
  documents: string[];
  /** Token of the "manage your request" link (the database keeps only its hash). */
  manageToken: string;
}

type Trades = Pick<
  MySqlTradeRepository,
  | "countActiveTradesByEmail"
  | "carStatus"
  | "takenCarSlots"
  | "isWithin72Hours"
  | "isSlotTaken"
  | "reserveCar"
  | "pickEmployee"
  | "insertAppointment"
  | "insertTrade"
  | "insertDocuments"
  | "notifyStaff"
  | "findTradeDetails"
>;

/** US-09 Request to buy a car. */
export class PurchaseRequestService {
  constructor(
    private readonly pool: Pool,
    private readonly trades: Trades,
    private readonly pricing: Pick<PricingService, "quoteCar" | "saveBreakdown">,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Price of a catalog car for a payment method (nothing is saved). */
  quote(carId: number, paymentMethod: PaymentMethod): Promise<PriceBreakdown> {
    return this.pricing.quoteCar(carId, paymentMethod);
  }

  /** D3: free appointment times for a car between now and the end of the 72-hour reservation. */
  async freeSlots(carId: number): Promise<string[]> {
    if ((await this.trades.carStatus(carId)) !== "Available") {
      throw new NotFoundError("Car not found or not available");
    }
    const now = this.clock();
    const until = new Date(now.getTime() + RESERVATION_HOURS * 60 * 60 * 1000);
    const taken = new Set(await this.trades.takenCarSlots(carId, toSqlDatetime(now), toSqlDatetime(until)));
    return businessSlots(now, until)
      .map(toSqlDatetime)
      .filter((slot) => !taken.has(slot));
  }

  async requestPurchase(input: PurchaseRequestInput): Promise<PurchaseRequestResult> {
    if ((await this.trades.countActiveTradesByEmail(input.clientEmail)) >= MAX_ACTIVE_TRADES_PER_CLIENT) {
      throw new ConflictError(
        `You already have ${MAX_ACTIVE_TRADES_PER_CLIENT} requests in progress. Finish or cancel one before starting another.`,
      );
    }

    const { token, hash } = createManageToken();
    let result: Omit<PurchaseRequestResult, "manageToken"> & { employee: { staffId: number; name: string; email: string } };
    try {
      result = await withTransaction(this.pool, async (conn) => {
        // The price is always calculated here (404 if the car is not Available, 422 without a base price).
        const breakdown = await this.pricing.quoteCar(input.carId, input.paymentMethod, conn);

        if (!(await this.trades.isWithin72Hours(conn, input.appointmentDatetime))) {
          throw new UnprocessableEntityError(
            `The appointment must be within the next ${RESERVATION_HOURS} hours, while the car stays reserved for you.`,
          );
        }
        // ONE conditional update: if another customer got the car first, 0 rows change.
        // It also locks the car's row, so requests for the same car go one at a time from here.
        if (!(await this.trades.reserveCar(conn, input.carId))) {
          throw new ConflictError(MSG_CAR_TAKEN);
        }
        if (await this.trades.isSlotTaken(conn, input.clientEmail, input.carId, input.appointmentDatetime)) {
          throw new ConflictError(MSG_SLOT_TAKEN);
        }

        const employee = await this.trades.pickEmployee(conn);
        if (!employee) {
          throw new ServiceUnavailableError("There are no employees available to take your request right now.");
        }

        const appointmentId = await this.trades.insertAppointment(conn, {
          clientName: input.clientName,
          clientPhone: input.clientPhone,
          clientEmail: input.clientEmail,
          manageTokenHash: hash,
          carId: input.carId,
          employeeId: employee.staffId,
          appointmentType: "Purchase",
          appointmentDatetime: input.appointmentDatetime,
        });
        const tradeId = await this.trades.insertTrade(conn, {
          appointmentId,
          employeeId: employee.staffId,
          carId: input.carId,
          tradeType: "Purchase",
          paymentMethod: input.paymentMethod,
          price: breakdown.finalPrice,
          estimatedPrice: null,
          listingPrice: null, // D8: the car's sale_price
          reserve72Hours: true,
        });
        await this.pricing.saveBreakdown(tradeId, breakdown, conn);
        await this.trades.insertDocuments(conn, tradeId, REQUIRED_DOCUMENTS.Purchase);
        await this.trades.notifyStaff(
          conn,
          employee.staffId,
          `New purchase request ${tradeId}: car ${input.carId}, appointment on ${input.appointmentDatetime}`,
        );

        const details = await this.trades.findTradeDetails(tradeId, conn);
        if (!details) throw new Error(`Trade ${tradeId} was not found after inserting it`);

        return {
          tradeId,
          appointmentId,
          status: details.status,
          reservedUntil: details.reservedUntil ?? "",
          appointmentDatetime: details.appointment.appointmentDatetime,
          paymentMethod: input.paymentMethod,
          car: { carId: details.car.carId, brand: details.car.brand, model: details.car.model, year: details.car.year },
          breakdown,
          documents: REQUIRED_DOCUMENTS.Purchase,
          employee,
        };
      });
    } catch (error) {
      // Second barriers: the UNIQUE key of active trades per car, and the customer's appointment times.
      if (isDuplicateEntry(error, "uq_appointments_client_email_datetime")) throw new ConflictError(MSG_SLOT_TAKEN);
      if (isDuplicateEntry(error)) throw new ConflictError(MSG_CAR_TAKEN);
      throw error;
    }

    // Only after the commit: emails never undo or delay the request.
    const { employee, ...response } = result;
    const carName = `${response.car.brand} ${response.car.model} ${response.car.year}`;
    enqueueMail({
      to: input.clientEmail,
      subject: `Your purchase request for the ${carName}`,
      text: [
        `Hello ${input.clientName},`,
        "",
        `We reserved the ${carName} for you until ${response.reservedUntil}.`,
        `Final price: $${response.breakdown.finalPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })} MXN (${input.paymentMethod}).`,
        `Your appointment: ${response.appointmentDatetime}.`,
        `Please bring: ${response.documents.join(", ")}.`,
        "",
        `See or cancel your request: ${manageLink(response.appointmentId, token)}`,
        "",
        "CarWeb",
      ].join("\n"),
    });
    enqueueMail({
      to: employee.email,
      subject: `New purchase request ${response.tradeId}`,
      text: `Hello ${employee.name},\n\nYou are responsible for purchase request ${response.tradeId} (car ${response.car.carId}). Appointment: ${response.appointmentDatetime}.\n\nCarWeb`,
    });
    logEvent("trade.purchase_requested", {
      appointmentId: response.appointmentId,
      tradeId: response.tradeId,
      carId: response.car.carId,
      price: response.breakdown.finalPrice,
    });

    return { ...response, manageToken: token };
  }
}
