import { HttpErrorResponse } from '@angular/common/http';

/** The message to show for a failed request (the API always answers `{ message }`). */
export function apiErrorText(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'Could not connect to the server.';
    if (error.status === 413) return 'The photos are too large. Each one must be 5 MB or less.';
    const message = (error.error as { message?: unknown } | null)?.message;
    if (typeof message === 'string') return message.charAt(0).toUpperCase() + message.slice(1);
  }
  return fallback;
}

/** CSS classes of a status pill: "In progress" -> "ws-pill ws-pill--in-progress". */
export function pillClass(status: string): string {
  return `ws-pill ws-pill--${status.toLowerCase().replace(/\s+/g, '-')}`;
}
