import { ConflictError } from "../errors/HttpError.js";

/**
 * D1: the only place that decides which status changes are valid, for a trade and for its car.
 * Pure (no database): the services call assertTransition before every conditional UPDATE.
 */
export type TradeStatus = "In progress" | "Pending approval" | "Completed" | "Rejected" | "Cancelled";
export type TransitionKind = "trade" | "car";

const TRANSITIONS: Record<TransitionKind, Record<string, readonly string[]>> = {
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

export class InvalidTransitionError extends ConflictError {
  constructor(kind: TransitionKind, from: string, to: string) {
    super(`A ${kind} with status ${from} cannot change to ${to}.`);
    this.name = "InvalidTransitionError";
  }
}

export function canTransition(kind: TransitionKind, from: string, to: string): boolean {
  return TRANSITIONS[kind][from]?.includes(to) ?? false;
}

/** Throws a 409 when the change is not in the table above. */
export function assertTransition(kind: TransitionKind, from: string, to: string): void {
  if (!canTransition(kind, from, to)) throw new InvalidTransitionError(kind, from, to);
}
