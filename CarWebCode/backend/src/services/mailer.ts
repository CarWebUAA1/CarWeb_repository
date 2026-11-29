import { logEvent } from "../utils/logger.js";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** "sofia.mendez@example.com" -> "s***@example.com" (logs never show the full address). */
export function maskEmail(email: string): string {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 1)}***@${domain}`;
}

/**
 * CarWeb has no email server yet: this mailer only writes the email to the log.
 * Connecting a real one (for example nodemailer with SMTP) means writing another
 * class with the same `send` and passing it to setMailer() when the app starts.
 */
export class LogMailer implements Mailer {
  async send(message: MailMessage): Promise<void> {
    logEvent("mail.sent", { to: maskEmail(message.to), subject: message.subject });
  }
}

let activeMailer: Mailer = new LogMailer();
const pending = new Set<Promise<void>>();

export function setMailer(mailer: Mailer): void {
  activeMailer = mailer;
}

export const MAIL_ATTEMPTS = 3;

/** Tries to send an email up to `attempts` times, waiting a bit longer after each failure. */
export async function sendWithRetry(
  mailer: Mailer,
  message: MailMessage,
  attempts = MAIL_ATTEMPTS,
  delayMs = 500,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await mailer.send(message);
      return;
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}

/**
 * Sends an email in the background. Call it only AFTER the transaction commits:
 * a slow or failing email server must never undo or delay the customer's request.
 */
export function enqueueMail(message: MailMessage): void {
  const task = sendWithRetry(activeMailer, message)
    .catch((error: unknown) => {
      logEvent("mail.failed", { to: maskEmail(message.to), subject: message.subject, error: String(error) });
    })
    .finally(() => pending.delete(task));
  pending.add(task);
}

/** Waits for the emails still being sent (used by the tests). */
export async function flushMailQueue(): Promise<void> {
  while (pending.size > 0) {
    await Promise.all([...pending]);
  }
}
