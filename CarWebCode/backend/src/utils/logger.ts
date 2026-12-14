const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Mexico_City", // the dealership's time zone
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

/**
 * Writes one structured line (JSON) per business event.
 * Only ids, dates and amounts: never names, emails, phones or tokens.
 */
export function logEvent(event: string, fields: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ event, date: localDateTime(), ...fields }));
}

/** "sofia.mendez@example.com" -> "s***@example.com" (logs never show the full address). */
function maskEmail(email: string): string {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 1)}***@${domain}`;
}

/**
 * CarWeb has no email server yet, so an email is only written to the log.
 * Call it only AFTER the transaction commits.
 */
export function sendMail(message: { to: string; subject: string; text: string }): void {
  logEvent("mail.sent", { to: maskEmail(message.to), subject: message.subject });
}
