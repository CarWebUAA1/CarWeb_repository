import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../conf/dbConnection.js";
import { HttpError } from "../errors/HttpError.js";

// Login lockout (LogIn user story): this many consecutive failures lock the account.
const MAX_FAILED_LOGINS = 3;
const LOCKOUT_MINUTES = 15;

export interface StaffInput {
  name: string;
  phone: string;
  email: string;
  role?: string;
  password?: string;
}

const toStaff = (r: RowDataPacket) => ({ id: r["staff_id"], name: r["name"], phone: r["phone"], email: r["email"], role: r["role"] });

/** UNIQUE email, or a staff member still referenced by other records. */
async function catchConflict<T>(work: Promise<T>, message: string): Promise<T> {
  try {
    return await work;
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "ER_DUP_ENTRY" || code === "ER_ROW_IS_REFERENCED_2") throw new HttpError(409, message);
    throw error;
  }
}

export async function login(email: string, password: string) {
  // is_locked uses the database clock, the same one that saved locked_until.
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT staff_id, name, email, password_hash, LOWER(role) AS role,
            (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked
       FROM staff WHERE email = ? LIMIT 1`,
    [email],
  );
  const user = rows[0];

  // A locked account is rejected before checking the password, even if it is right.
  if (user && Number(user["is_locked"]) === 1) {
    throw new HttpError(423, `Too many failed attempts. The account is locked for ${LOCKOUT_MINUTES} minutes.`, { ok: false });
  }
  if (!user || !(await bcrypt.compare(password, user["password_hash"]))) {
    if (user) {
      // MySQL evaluates SET from left to right, so both expressions read the old
      // failed_attempts. The 3rd failure locks the account and restarts the count.
      await pool.execute(
        `UPDATE staff
            SET locked_until = IF(failed_attempts + 1 >= ?, NOW() + INTERVAL ? MINUTE, NULL),
                failed_attempts = IF(failed_attempts + 1 >= ?, 0, failed_attempts + 1)
          WHERE staff_id = ?`,
        [MAX_FAILED_LOGINS, LOCKOUT_MINUTES, MAX_FAILED_LOGINS, user["staff_id"]],
      );
    }
    throw new HttpError(401, "Invalid email or password.", { ok: false });
  }

  // Only consecutive failures count: a successful login clears them.
  await pool.execute("UPDATE staff SET failed_attempts = 0, locked_until = NULL WHERE staff_id = ?", [user["staff_id"]]);
  const secret = process.env["JWT_SECRET"];
  if (!secret) throw new Error("JWT_SECRET is not configured");
  const role = String(user["role"]);
  const token = jwt.sign({ role }, secret, { subject: String(user["staff_id"]), expiresIn: "8h" });
  return { ok: true, message: "Login successful.", token, user: { id: user["staff_id"], name: user["name"], email: user["email"], role } };
}

export async function listStaff(search = "") {
  const pattern = `%${search}%`;
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT staff_id, name, phone, email, LOWER(role) AS role FROM staff
      WHERE ? = '' OR name LIKE ? OR CAST(staff_id AS CHAR) LIKE ?
      ORDER BY name, staff_id`,
    [search, pattern, pattern],
  );
  return { staff: rows.map(toStaff) };
}

export async function getStaff(id: number) {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT staff_id, name, phone, email, LOWER(role) AS role FROM staff WHERE staff_id = ?", [id]);
  if (!rows[0]) throw new HttpError(404, "Staff member not found.");
  return { staff: toStaff(rows[0]) };
}

export async function registerStaff(s: StaffInput) {
  const hash = await bcrypt.hash(s.password ?? "", 10);
  const [result] = await catchConflict(
    pool.execute<ResultSetHeader>("INSERT INTO staff (name, phone, email, password_hash, role) VALUES (?, ?, ?, ?, ?)", [s.name, s.phone, s.email, hash, s.role ?? "employee"]),
    "Email is already in use or the staff member is referenced by existing records.",
  );
  return { message: "Staff member registered.", staffId: result.insertId };
}

/** The manager edits a staff member (with `role`) or a staff member edits their own profile (without it). */
export async function updateStaff(id: number, s: StaffInput, conflictMessage: string) {
  const sets = ["name = ?", "phone = ?", "email = ?"];
  const values: (string | number)[] = [s.name, s.phone, s.email];
  if (s.role) {
    sets.push("role = ?");
    values.push(s.role);
  }
  if (s.password) {
    // A new password set by the manager also unlocks the account.
    sets.push("password_hash = ?", ...(s.role ? ["failed_attempts = 0", "locked_until = NULL"] : []));
    values.push(await bcrypt.hash(s.password, 10));
  }
  const [result] = await catchConflict(
    pool.execute<ResultSetHeader>(`UPDATE staff SET ${sets.join(", ")} WHERE staff_id = ?`, [...values, id]),
    conflictMessage,
  );
  // 0 rows changed is also a row whose data did not change: tell them apart.
  if (result.affectedRows === 0) await getStaff(id);
}

export async function deleteStaff(id: number, currentId: number) {
  if (id === currentId) throw new HttpError(400, "A manager cannot deactivate their own account.");
  const [result] = await catchConflict(
    pool.execute<ResultSetHeader>("DELETE FROM staff WHERE staff_id = ?", [id]),
    "The account could not be removed because it has related records.",
  );
  if (result.affectedRows === 0) throw new HttpError(404, "Staff member not found.");
}
