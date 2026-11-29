/** Time zone of the dealership: every log line shows its local date and time. */
export const LOCAL_TIME_ZONE = "America/Mexico_City";

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: LOCAL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** "YYYY-MM-DD HH:MM:SS" in Mexico City time. */
export function localDateTime(date: Date = new Date()): string {
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts["year"]}-${parts["month"]}-${parts["day"]} ${parts["hour"]}:${parts["minute"]}:${parts["second"]}`;
}

export type LogFields = Record<string, string | number | boolean | null | undefined>;

/**
 * Writes one structured line (JSON) per business event.
 * Only ids, dates and amounts: never names, emails, phones or tokens.
 * Customers have no account, so their id in the logs is the appointmentId.
 */
export function logEvent(event: string, fields: LogFields = {}, out: Pick<Console, "log"> = console): void {
  out.log(JSON.stringify({ event, date: localDateTime(), ...fields }));
}
