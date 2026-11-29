import type { Request, Response } from "express";
import type { RowDataPacket } from "mysql2";
import { pool } from "../conf/dbConnection.js";
import { BadRequestError } from "../errors/HttpError.js";
import { MIN_PRICE, type SaleOfferService } from "../services/saleOffer.service.js";
import { parseId } from "../validators/appointment.js";
import { readCarOffer, readPlates, readVin, type CarOffer } from "../validators/carOffer.js";
import { rejectUnknownFields } from "../validators/purchaseRequest.js";

const MAX_ABOVE_ESTIMATE = 1.10;         // the customer can ask up to 10% above the estimate
const PRICE_COOLDOWN_HOURS = 24;         // the listing price can change once every 24 hours

const CAR_FIELDS = ["brand", "model", "year", "version", "mileage", "fuelType", "transmission", "color", "plates", "vin"];
const OFFER_FIELDS = [...CAR_FIELDS, "appointmentId", "token", "photos", "acceptEstimate"];

function readCar(body: unknown, allowed: readonly string[]): CarOffer {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        throw new BadRequestError("The request body must be a JSON object");
    }
    // A price (or anything else) sent by the browser is refused, never used.
    rejectUnknownFields(body as Record<string, unknown>, allowed);
    const offer = readCarOffer(body);
    if (typeof offer === "string") throw new BadRequestError(offer);
    return offer;
}


export class SaleOffersController {
    constructor(private readonly service: SaleOfferService) {}

    // POST /sale-offers/estimate
    // Body: { brand, model, year, version, mileage, fuelType, transmission, color } (plates and vin are optional here)
    // Only shows the estimate and its breakdown, nothing is saved.
    estimateOffer = async (req: Request, res: Response): Promise<void> => {
        const car = readCar(req.body, CAR_FIELDS);
        res.status(200).json(await this.service.estimate(car));
    };


    // POST /sale-offers
    // Body: the same car data + { vin, plates?, appointmentId, token, photos: ["data:image/jpeg;base64,..."], acceptEstimate: true }
    // Customers have no account: their "Sale evaluation" appointment and the token in its link prove who they are.
    createOffer = async (req: Request, res: Response): Promise<void> => {
        const car = readCar(req.body, OFFER_FIELDS);
        const { appointmentId, token, vin, plates, photos, acceptEstimate } = req.body as Record<string, unknown>;

        const id = parseId(appointmentId, "appointmentId");
        if (typeof token !== "string" || !token.trim()) throw new BadRequestError("token is required");
        const cleanVin = readVin(vin);
        if (!cleanVin) throw new BadRequestError("vin must have 17 letters and numbers");
        const cleanPlates = readPlates(plates);
        if (typeof cleanPlates === "string") throw new BadRequestError(cleanPlates);

        const result = await this.service.offer({
            car: { ...car, vin: cleanVin, plates: cleanPlates.plates },
            appointmentId: id,
            token: token.trim(),
            photos: Array.isArray(photos) ? photos : [],
            acceptEstimate,
        });
        res.status(201).json(result);
    };


    // PATCH /sale-offers/:id/listing-price
    // Body: { "token": "token from the email link", "listingPrice": 230000 }
    public async updateListingPrice(req: Request, res: Response) {
        const id = Number(req.params["id"]);
        if (!Number.isInteger(id) || id <= 0) {
            res.status(400).json({ message: "this id is not valid" });
            return;
        }

        const { token, listingPrice } = req.body ?? {};

        if (typeof token !== "string" || !token.trim()) {
            res.status(400).json({ message: "token is required" });
            return;
        }

        // a real number, at least the minimum, with up to 2 decimals
        if (typeof listingPrice !== "number" || !Number.isFinite(listingPrice) || listingPrice < MIN_PRICE ||
            Math.round(listingPrice * 100) / 100 !== listingPrice) {
            res.status(400).json({ message: `listingPrice must be a number of at least ${MIN_PRICE} with up to 2 decimals` });
            return;
        }

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            //in_cooldown uses the database clock, the same one that saved last_price_edit
            const [rows] = await connection.execute<RowDataPacket[]>(
                "select t.trade_type, t.status, t.is_active, t.estimated_price, t.listing_price, t.employee_id, a.client_email, t.last_price_edit > NOW() - INTERVAL ? HOUR as in_cooldown from trades t join appointments a on a.appointment_id = t.appointment_id where t.trade_id = ? and a.manage_token_hash = SHA2(?, 256) for update",
                [PRICE_COOLDOWN_HOURS, id, token.trim()],
            );
            const trade = rows[0];

            if (!trade) {
                await connection.rollback();
                res.status(404).json({ message: "sale request has not been found" });
                return;
            }
            if (trade["trade_type"] !== "Sale" || trade["status"] !== "In progress" || !trade["is_active"]) {
                await connection.rollback();
                res.status(409).json({ message: "the listing price can only be changed while the sale request is in progress" });
                return;
            }
            if (trade["in_cooldown"]) {
                await connection.rollback();
                res.status(409).json({ message: `the listing price can only be changed once every ${PRICE_COOLDOWN_HOURS} hours` });
                return;
            }

            const estimate = Number(trade["estimated_price"]);
            const maxPrice = Math.round(estimate * MAX_ABOVE_ESTIMATE * 100) / 100;
            if (listingPrice > maxPrice) {
                await connection.rollback();
                res.status(400).json({ message: `listingPrice can be at most 10% above the estimate (${maxPrice})` });
                return;
            }

            const previousPrice = trade["listing_price"] === null ? null : Number(trade["listing_price"]);

            await connection.execute(
                "update trades set listing_price = ?, last_price_edit = NOW() where trade_id = ?",
                [listingPrice, id],
            );

            await connection.execute(
                "insert into notifications (staff_id, message) values (?, ?)",
                [trade["employee_id"], `Sale offer ${id}: listing price changed from ${previousPrice} to ${listingPrice}`],
            );

            await connection.execute(
                "insert into trade_logs (client_email, trade_id, action, estimated_price, previous_price, new_price) values (?,?,?,?,?,?)",
                [trade["client_email"], id, "Listing price changed", estimate, previousPrice, listingPrice],
            );

            await connection.commit();
            res.status(200).json({
                message: "listing price has been updated",
                tradeId: id,
                previousPrice,
                listingPrice,
            });
        } catch (error) {
            await connection.rollback();
            console.error(error);
            res.status(500).json({ message: "internal server error" });
        } finally {
            connection.release();
        }
    }
}