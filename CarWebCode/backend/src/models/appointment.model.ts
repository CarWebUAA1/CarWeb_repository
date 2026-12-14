// Appointments (sql/schema.sql: table appointments). Customers have no account:
// the token of their "manage your appointment" link proves who they are.

export const APPOINTMENT_TYPES = ["Viewing", "Test drive", "Purchase", "Sale evaluation"] as const;
export const STATUS_ACTIONS = ["Confirmed", "Rejected", "Cancelled"] as const;
/** Only these appointments take a slot and can still be changed. */
export const ACTIVE_APPOINTMENT = ["Pending", "Confirmed"];

export type AppointmentType = (typeof APPOINTMENT_TYPES)[number];
export type StatusAction = (typeof STATUS_ACTIONS)[number];

export interface NewAppointment {
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  /** Null only for a "Sale evaluation": the customer's car is not in the inventory yet. */
  carId: number | null;
  appointmentType: AppointmentType;
  appointmentDatetime: string;
}

export interface AppointmentListItem extends NewAppointment {
  appointmentId: number;
  car: string | null;
  status: string;
  employeeId: number | null;
  employeeName: string | null;
  createdAt: string;
}
