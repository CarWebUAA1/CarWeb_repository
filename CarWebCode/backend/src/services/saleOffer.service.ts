import type { Pool } from "mysql2/promise";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  UnprocessableEntityError,
} from "../errors/HttpError.js";
import { REQUIRED_DOCUMENTS, type MySqlTradeRepository } from "../repositories/trade.repository.js";
import { logEvent } from "../utils/logger.js";
import { hashManageToken, manageLink } from "../utils/manageToken.js";
import { checkPhoto, deletePhotos, savePhotos, type Photo } from "../utils/photo.util.js";
import { isDuplicateEntry, withTransaction } from "../utils/transaction.js";
import type { CarOffer } from "../validators/carOffer.js";
import { enqueueMail } from "./mailer.js";
import type { PriceBreakdown } from "./pricing.engine.js";
import type { PricingService } from "./pricing.service.js";
import { MAX_ACTIVE_TRADES_PER_CLIENT } from "./purchaseRequest.service.js";

export const ESTIMATE_LABEL = "Estimated – subject to inspection";
export const MIN_PHOTOS = 3;
export const MAX_PHOTOS = 10;
/** Team rule kept from the first version of US-10: the dealership does not buy cheaper cars online. */
export const MIN_PRICE = 20_000;
export const BELOW_MINIMUM = `The estimate is below the minimum price we buy online (${MIN_PRICE}), please schedule a sale evaluation.`;

export interface SaleEstimate {
  estimatedPrice: number;
  label: string;
  breakdown: PriceBreakdown;
}

export interface SaleOfferInput {
  car: CarOffer & { vin: string; plates: string | null };
  appointmentId: number;
  token: string;
  photos: unknown[];
  acceptEstimate: unknown;
}

export interface SaleOfferResult extends SaleEstimate {
  message: string;
  tradeId: number;
  carId: number;
  status: string;
  documents: string[];
}

type Trades = Pick<
  MySqlTradeRepository,
  | "countActiveTradesByEmail"
  | "findSaleAppointment"
  | "findStaff"
  | "pickEmployee"
  | "insertOfferedCar"
  | "linkCarToAppointment"
  | "insertTrade"
  | "insertDocuments"
  | "notifyStaff"
  | "insertSaleOfferLog"
>;

/** US-10 Offer my car for sale: the estimate (step 1) and the sale request (step 2). */
export class SaleOfferService {
  constructor(
    private readonly pool: Pool,
    private readonly trades: Trades,
    private readonly pricing: Pick<PricingService, "estimateOffer" | "saveBreakdown">,
  ) {}

  /** Step 1: estimate with its breakdown. Nothing is saved and no photos are needed. */
  async estimate(car: CarOffer): Promise<SaleEstimate> {
    const breakdown = await this.pricing.estimateOffer(car);
    if (breakdown.finalPrice < MIN_PRICE) throw new UnprocessableEntityError(BELOW_MINIMUM);
    return { estimatedPrice: breakdown.finalPrice, label: ESTIMATE_LABEL, breakdown };
  }

  /** Step 2: only if the customer accepts the estimate, creates the car, the Sale trade and its paperwork. */
  async offer(input: SaleOfferInput): Promise<SaleOfferResult> {
    if (input.acceptEstimate !== true) {
      throw new BadRequestError("The estimate must be accepted to create the sale request.");
    }
    const photos = this.checkPhotos(input.photos);

    // Calculated again here: a price sent by the browser is never trusted.
    const estimate = await this.estimate(input.car);
    const tokenHash = hashManageToken(input.token);

    let saved: string[] = [];
    try {
      const result = await withTransaction(this.pool, async (conn) => {
        const appointment = await this.trades.findSaleAppointment(conn, input.appointmentId, tokenHash);
        // Wrong id or wrong token: the same answer, so nobody can guess other appointments.
        if (!appointment) throw new NotFoundError("Appointment not found");
        if (appointment.appointmentType !== "Sale evaluation" || !["Pending", "Confirmed"].includes(appointment.status)) {
          throw new ConflictError("Only a pending or confirmed sale evaluation appointment can receive a car offer.");
        }
        if (appointment.carId !== null) throw new ConflictError("This appointment already has a car offer.");

        if ((await this.trades.countActiveTradesByEmail(appointment.clientEmail, conn)) >= MAX_ACTIVE_TRADES_PER_CLIENT) {
          throw new ConflictError(
            `You already have ${MAX_ACTIVE_TRADES_PER_CLIENT} requests in progress. Finish or cancel one before starting another.`,
          );
        }

        // The employee of the appointment; if there is none, the one with the fewest active trades (D2).
        const employee = appointment.employeeId
          ? await this.trades.findStaff(conn, appointment.employeeId)
          : await this.trades.pickEmployee(conn);
        if (!employee) throw new ServiceUnavailableError("There are no employees available to take your request right now.");

        saved = await savePhotos(photos);
        const carId = await this.trades.insertOfferedCar(conn, input.car, saved);
        await this.trades.linkCarToAppointment(conn, input.appointmentId, carId);

        const price = estimate.estimatedPrice;
        const tradeId = await this.trades.insertTrade(conn, {
          appointmentId: input.appointmentId,
          employeeId: employee.staffId,
          carId,
          tradeType: "Sale",
          paymentMethod: null,
          price: null, // D8: set after the inspection (flow 5)
          estimatedPrice: price,
          listingPrice: price, // the customer may raise it later (up to +10 %, see updateListingPrice)
          reserve72Hours: false,
        });
        await this.pricing.saveBreakdown(tradeId, estimate.breakdown, conn);
        await this.trades.insertDocuments(conn, tradeId, REQUIRED_DOCUMENTS.Sale);
        await this.trades.notifyStaff(
          conn,
          employee.staffId,
          `New sale offer ${tradeId}: ${input.car.brand} ${input.car.model} ${input.car.year}, estimated ${price}`,
        );
        await this.trades.insertSaleOfferLog(conn, appointment.clientEmail, tradeId, price);
        return { tradeId, carId, appointment, employee };
      });

      const { tradeId, carId, appointment, employee } = result;
      const carName = `${input.car.brand} ${input.car.model} ${input.car.year}`;
      const amount = estimate.estimatedPrice.toLocaleString("en-US", { minimumFractionDigits: 2 });
      enqueueMail({
        to: appointment.clientEmail,
        subject: `Your offer for the ${carName}`,
        text: [
          `Hello ${appointment.clientName},`,
          "",
          `We received your ${carName}. ${ESTIMATE_LABEL}: $${amount} MXN.`,
          `Your sale evaluation: ${appointment.appointmentDatetime}.`,
          `Please bring: ${REQUIRED_DOCUMENTS.Sale.join(", ")}.`,
          "",
          `See your request: ${manageLink(input.appointmentId, input.token)}`,
          "",
          "CarWeb",
        ].join("\n"),
      });
      enqueueMail({
        to: employee.email,
        subject: `New sale offer ${tradeId}`,
        text: `Hello ${employee.name},\n\nYou are responsible for sale offer ${tradeId} (${carName}). Evaluation: ${appointment.appointmentDatetime}.\n\nCarWeb`,
      });
      logEvent("trade.sale_offered", { appointmentId: input.appointmentId, tradeId, carId, estimatedPrice: estimate.estimatedPrice });

      return {
        message: "Sale request has been created",
        tradeId,
        carId,
        status: "In progress",
        ...estimate,
        documents: REQUIRED_DOCUMENTS.Sale,
      };
    } catch (error) {
      // Nothing was saved in the database, so the photos go too.
      await deletePhotos(saved);
      if (isDuplicateEntry(error, "vin")) throw new ConflictError("A car with this VIN is already registered.");
      if (isDuplicateEntry(error)) throw new ConflictError("This request was already created.");
      throw error;
    }
  }

  private checkPhotos(photos: unknown[]): Photo[] {
    if (!Array.isArray(photos) || photos.length < MIN_PHOTOS || photos.length > MAX_PHOTOS) {
      throw new BadRequestError(`Send between ${MIN_PHOTOS} and ${MAX_PHOTOS} photos.`);
    }
    const checked = photos.map(checkPhoto);
    if (checked.includes("too-large")) throw new PayloadTooLargeError("Every photo must be 5 MB or less.");
    if (checked.includes("invalid")) throw new BadRequestError("Every photo must be a real JPG or PNG image.");
    return checked as Photo[];
  }
}
