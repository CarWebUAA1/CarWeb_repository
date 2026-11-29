import { Router } from "express";
import { pool } from "../conf/dbConnection.js";
import { CarController } from "../controllers/car.controller.js";
import { MySqlCarRepository } from "../repositories/car.repository.js";
import { CarService } from "../services/car.service.js";
import CarsRoutes from "./Cars.routes.js";
import { createCarRouter } from "./car.routes.js";
import usersRoutes from "./userRoutes.ts";
import { SparePartController } from "../controllers/sparePart.controller.js";
import { MySqlSparePartRepository } from "../repositories/sparePart.repository.js";
import { SparePartService } from "../services/sparePart.service.js";
import { createSparePartRouter } from "./sparePart.routes.js";
import { TestDriveController } from "../controllers/testDrive.controller.js";
import { MySqlTestDriveRepository } from "../repositories/testDrive.repository.js";
import { TestDriveService } from "../services/testDrive.service.js";
import { createTestDriveRouter } from "./testDrive.routes.js";
import AppointmentsRoutes from "./Appointments.routes.js";
import { createSaleOffersRouter } from "./SaleOffers.routes.js";
import { SaleOffersController } from "../controllers/SaleOffers.controller.js";
import { SaleOfferService } from "../services/saleOffer.service.js";
import { AppointmentController } from "../controllers/appointment.controller.js";
import { MySqlAppointmentRepository } from "../repositories/appointment.repository.js";
import { AppointmentService } from "../services/appointment.service.js";
import { createAppointmentRouter } from "./appointment.routes.js";
import { ManagerDataController } from "../controllers/managerData.controller.js";
import { createManagerDataRouter } from "./managerData.routes.js";
import type { RowDataPacket } from "mysql2";
import { PurchaseRequestController } from "../controllers/purchaseRequest.controller.js";
import { createPublicWriteLimiter } from "../middlewares/rateLimit.js";
import { PricingRepository } from "../repositories/pricing.repository.js";
import { MySqlTradeRepository } from "../repositories/trade.repository.js";
import { ManagerAlertService } from "../services/managerAlert.service.js";
import { PricingService } from "../services/pricing.service.js";
import { PurchaseRequestService } from "../services/purchaseRequest.service.js";
import { createPurchaseRequestRouter } from "./purchaseRequest.routes.js";
import { TradeController } from "../controllers/trade.controller.js";
import { TradeService } from "../services/trade.service.js";
import { createTradeRouter } from "./trade.routes.js";
import { TradeClosingController } from "../controllers/tradeClosing.controller.js";
import { TradeClosingRepository } from "../repositories/tradeClosing.repository.js";
import { ContractService } from "../services/contract.service.js";
import { TradeClosingService } from "../services/tradeClosing.service.js";

export class AppRoutes {
    static get router(): Router {
        const router = Router();

        // Flow 4: price breakdowns (US-11) and purchase requests (US-09).
        // Mounted first: GET /cars/:id/quote must not be taken by the catalog's GET /cars/:id.
        const pricingRepository = new PricingRepository(pool);
        const pricingService = new PricingService(pricingRepository, new ManagerAlertService(pricingRepository), pool);
        const tradeRepository = new MySqlTradeRepository(pool);
        const writeLimiter = createPublicWriteLimiter();
        router.use(createPurchaseRequestRouter(
            new PurchaseRequestController(new PurchaseRequestService(pool, tradeRepository, pricingService)),
            writeLimiter,
        ));
        // Requests seen from the customer's appointment link, and closing a trade (flow 6) for the staff.
        const closingRepository = new TradeClosingRepository(pool);
        const contractService = new ContractService(pool, closingRepository);
        router.use(createTradeRouter(
            new TradeController(new TradeService(pool, tradeRepository)),
            new TradeClosingController(new TradeClosingService(pool, closingRepository, tradeRepository, contractService), contractService),
        ));

        // Inventory management (US-20). Mounted first: its fixed paths (/getAllCars, ...)
        // must be matched before the catalog's GET /:id below.
        router.use("/cars", CarsRoutes);

        // Public catalog (US-03) and car details (US-05): GET /cars?page=N and GET /cars/:id.
        const catalogController = new CarController(new CarService(new MySqlCarRepository(pool)));
        router.use("/cars", createCarRouter(catalogController));

        router.use("/users", usersRoutes);

        // Customer appointment requests.
        const appointmentController = new AppointmentController(
          new AppointmentService(
           new MySqlAppointmentRepository(pool)
          )
        );

        router.use("/appointments", createAppointmentRouter(appointmentController));

        // Customer side of an appointment (manage link token): view, modify and cancel.
        router.use("/appointments", AppointmentsRoutes);

        // Offer my car for sale (US-10): estimate, create the sale request, change the listing price.
        router.use("/sale-offers", createSaleOffersRouter(
            new SaleOffersController(new SaleOfferService(pool, tradeRepository, pricingService)),
            writeLimiter,
        ));

        // Test drive scheduling, rejecting overlapping schedules for the same car.
        const testDriveController = new TestDriveController(new TestDriveService(new MySqlTestDriveRepository(pool)));
        router.use("/test-drives", createTestDriveRouter(testDriveController));
        
        const sparePartController = new SparePartController(
            new SparePartService(
                new MySqlSparePartRepository(pool)
            )
        );

        router.use("/spare-parts", createSparePartRouter(sparePartController));

        const managerDataController = new ManagerDataController(async (sql) => {
            const [rows] = await pool.execute<RowDataPacket[]>(sql);
            return rows;
        });
        router.use("/manager/data", createManagerDataRouter(managerDataController));
        
        return router;
    }
}
