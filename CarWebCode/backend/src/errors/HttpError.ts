/** An error with the HTTP status to answer. errorHandler sends `{ message, ...details }`. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Extra fields for the response body, for example { missing: [...] }. */
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
