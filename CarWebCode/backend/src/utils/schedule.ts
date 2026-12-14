/** Minutes between two appointment slots. */
const SLOT_MINUTES = 30;

/** Date -> "YYYY-MM-DD HH:MM:SS" (local time, the format of MySQL DATETIME). */
export function toSqlDatetime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** "YYYY-MM-DD HH:MM:SS" (local time) -> Date. */
export const fromSqlDatetime = (value: string) => new Date(value.replace(" ", "T"));

/**
 * Business hours of the dealership: Monday to Friday 9:00 to 17:00,
 * Saturday 9:00 to 15:00, closed on Sunday.
 */
export function isBusinessHour(date: Date): boolean {
  const day = date.getDay();
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (day === 0) return false;
  return minutes >= 540 && minutes <= (day === 6 ? 900 : 1020);
}

/** Every slot (on the hour or half hour) strictly after `from` and no later than `to`, in business hours. */
export function businessSlots(from: Date, to: Date): Date[] {
  const slot = new Date(from);
  slot.setSeconds(0, 0);
  slot.setMinutes(Math.floor(slot.getMinutes() / SLOT_MINUTES) * SLOT_MINUTES + SLOT_MINUTES);

  const slots: Date[] = [];
  while (slot <= to) {
    if (isBusinessHour(slot)) slots.push(new Date(slot));
    slot.setMinutes(slot.getMinutes() + SLOT_MINUTES);
  }
  return slots;
}
