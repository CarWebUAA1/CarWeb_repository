import { HttpError } from "../errors/HttpError.js";

/**
 * D1: the only place that decides which status changes are valid, for a trade and for its car.
 * Pure (no database): the services call assertTransition before every conditional UPDATE.
 */
const TRANSITIONS: Record<"trade" | "car", Record<string, readonly string[]>> = {
  trade: {
    // register, cancel (staff), reject (flow 5: fake document or stolen car)
    "In progress": ["Pending approval", "Cancelled", "Rejected"],
    // return to the employee, approve, reject
    "Pending approval": ["In progress", "Completed", "Rejected"],
  },
  car: {
    // Purchase approved; Purchase rejected or cancelled
    Reserved: ["Sold", "Available"],
    // Sale approved: for sale, or only good for spare parts
    "Pending evaluation": ["Available", "Spare parts"],
  },
};

/** Throws a 409 when the change is not in the table above. */
export function assertTransition(kind: "trade" | "car", from: string, to: string): void {
  if (!TRANSITIONS[kind][from]?.includes(to)) throw new HttpError(409, `A ${kind} with status ${from} cannot change to ${to}.`);
}
