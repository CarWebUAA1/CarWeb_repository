import dotenv from 'dotenv';
import { Server } from './server.ts';
import routes from "./routes/index.ts";
import { pool } from './conf/dbConnection.ts';
import { startReservationExpiryJob } from './jobs/reservationExpiry.job.ts';

dotenv.config();

const port = Number(process.env["PORT"]);

async function main() {
  try {
    // Fails fast when the database is unreachable.
    await pool.query("SELECT 1");
    new Server({ port, routes }).start();
    // Releases trade reservations older than 72 hours, every 5 minutes (never while testing).
    if (process.env["NODE_ENV"] !== "test") startReservationExpiryJob();
  } catch (e) {
    console.log(e);
    process.exit(1);
  }
}

main();
