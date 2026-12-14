import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { HttpError } from "../errors/HttpError.js";
import type { NewTestDrive, TestDrive } from "../models/testDrive.model.js";
import { sqlDate, withTransaction } from "../utils/transaction.js";

/** Schedules a test drive; 409 if the car already has one in that time range. Check and insert are atomic. */
export function scheduleTestDrive(input: NewTestDrive): Promise<TestDrive> {
  return withTransaction(async (conn) => {
    // Locking the car row serializes every scheduling for this car: two simultaneous
    // requests cannot both pass the overlap check and then both insert.
    const [cars] = await conn.query<RowDataPacket[]>("SELECT car_id FROM cars WHERE car_id = ? FOR UPDATE", [input.carId]);
    if (cars.length === 0) throw new HttpError(404, "Car not found");

    const [staff] = await conn.query<RowDataPacket[]>("SELECT staff_id FROM staff WHERE staff_id = ?", [input.employeeId]);
    if (staff.length === 0) throw new HttpError(404, "Staff member not found");

    const [appointments] = await conn.query<RowDataPacket[]>(
      `SELECT a.appointment_type, td.test_drive_id
         FROM appointments a LEFT JOIN test_drives td ON td.appointment_id = a.appointment_id
        WHERE a.appointment_id = ?`,
      [input.appointmentId],
    );
    const appointment = appointments[0];
    if (!appointment) throw new HttpError(404, "Appointment not found");
    if (appointment["appointment_type"] !== "Test drive") throw new HttpError(409, "The appointment is not a test drive appointment");
    if (appointment["test_drive_id"] !== null) throw new HttpError(409, "The appointment already has a test drive");

    // Two ranges overlap when each one starts before the other ends (touching ranges are allowed).
    const [overlaps] = await conn.query<RowDataPacket[]>(
      `SELECT ${sqlDate("schedule_start", "schedule_start")}, ${sqlDate("schedule_end", "schedule_end")}
         FROM test_drives
        WHERE car_id = ? AND schedule_start < ? AND schedule_end > ?
        ORDER BY schedule_start LIMIT 1`,
      [input.carId, input.scheduleEnd, input.scheduleStart],
    );
    const overlap = overlaps[0];
    if (overlap) {
      throw new HttpError(409, `The car already has a test drive from ${overlap["schedule_start"]} to ${overlap["schedule_end"]}`);
    }

    const [insert] = await conn.query<ResultSetHeader>(
      "INSERT INTO test_drives (appointment_id, employee_id, car_id, schedule_start, schedule_end) VALUES (?, ?, ?, ?, ?)",
      [input.appointmentId, input.employeeId, input.carId, input.scheduleStart, input.scheduleEnd],
    );
    return { id: insert.insertId, ...input };
  });
}

/** "Test drive" appointments from today on, pending or confirmed, without a test drive yet. */
export async function listPendingTestDriveAppointments() {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT a.appointment_id, a.client_name, ${sqlDate("a.appointment_datetime", "appointment_datetime")},
            a.car_id, CONCAT(c.brand, ' ', c.model, ' ', c.year) AS car
       FROM appointments a
       LEFT JOIN cars c ON c.car_id = a.car_id
      WHERE a.appointment_type = 'Test drive'
        AND a.status IN ('Pending', 'Confirmed')
        AND a.appointment_datetime >= CURDATE()
        AND NOT EXISTS (SELECT 1 FROM test_drives td WHERE td.appointment_id = a.appointment_id)
      ORDER BY a.appointment_datetime`,
  );
  return rows.map((r) => ({
    appointmentId: r["appointment_id"],
    clientName: r["client_name"],
    appointmentDatetime: r["appointment_datetime"],
    carId: r["car_id"],
    car: r["car"],
  }));
}

/** Test drives that have not finished yet, earliest first. */
export async function listUpcomingTestDrives() {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT td.test_drive_id, ${sqlDate("td.schedule_start", "schedule_start")}, ${sqlDate("td.schedule_end", "schedule_end")},
            td.car_id, CONCAT(c.brand, ' ', c.model, ' ', c.year) AS car, a.client_name, e.name AS employee_name
       FROM test_drives td
       JOIN cars c         ON c.car_id = td.car_id
       JOIN appointments a ON a.appointment_id = td.appointment_id
       JOIN staff e        ON e.staff_id = td.employee_id
      WHERE td.schedule_end >= NOW()
      ORDER BY td.schedule_start`,
  );
  return rows.map((r) => ({
    id: r["test_drive_id"],
    scheduleStart: r["schedule_start"],
    scheduleEnd: r["schedule_end"],
    carId: r["car_id"],
    car: r["car"],
    clientName: r["client_name"],
    employeeName: r["employee_name"],
  }));
}
