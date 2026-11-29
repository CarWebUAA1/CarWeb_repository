import express, { Router } from "express";
import cors from "cors";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";

/** Origin of the Angular app. Only this origin may read the API's responses from a browser. */
export const DEFAULT_FRONTEND_ORIGIN = "http://localhost:4200";

interface serverOptions{
    port:number,
    routes:Router
}

export class Server {
    server = express();

    private readonly port: number;
    constructor(options:serverOptions) {
        this.port = options.port;

        // Configured here (not in start) so tests can use `server` without listening on a port.
        // Security headers (nosniff, frame protection, HSTS...) on every response, errors included.
        this.server.use(helmet());
        this.server.use(cors({ origin: process.env["FRONTEND_ORIGIN"] || DEFAULT_FRONTEND_ORIGIN }));
        // Sale offers carry 3-10 photos of up to 5 MB each as base64 (about +33%),
        // so only that route accepts big bodies. The default parser skips already-parsed bodies.
        this.server.use('/api/v1/sale-offers', express.json({ limit: '70mb' }));
        this.server.use(express.json());
        this.server.use('/api/v1', options.routes);
        this.server.use(notFoundHandler);
        this.server.use(errorHandler);
    }

    start() {
        this.server.listen(this.port, () => {
            console.log(`server running on port: ${this.port}`);
        });
    }
}
