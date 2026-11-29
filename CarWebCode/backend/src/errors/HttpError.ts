export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Extra fields for the response body, for example { missing: [...] }. */
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export class BadRequestError extends HttpError {
  constructor(message: string) {
    super(400, message);
  }
}

export class NotFoundError extends HttpError {
  constructor(message: string) {
    super(404, message);
  }
}

export class ConflictError extends HttpError {
  constructor(message: string) {
    super(409, message);
  }
}

export class PayloadTooLargeError extends HttpError {
  constructor(message: string) {
    super(413, message);
  }
}

export class UnprocessableEntityError extends HttpError {
  constructor(message: string) {
    super(422, message);
  }
}

export class ServiceUnavailableError extends HttpError {
  constructor(message: string) {
    super(503, message);
  }
}

/** 409 with the full list of what is still missing, for example ["inspection", "document:Proof of address"]. */
export class MissingRequirementsError extends HttpError {
  constructor(message: string, missing: string[]) {
    super(409, message, { missing });
  }
}

/** 422 when the data that goes into a document is incomplete. */
export class IncompleteDataError extends HttpError {
  constructor(message: string, missing: string[]) {
    super(422, message, { missing });
  }
}
