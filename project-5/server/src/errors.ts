export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

export class NotFoundError extends HttpError {
  constructor(message = "Not found") {
    super(404, message);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = "You do not have permission to do this") {
    super(403, message);
  }
}

export class ConflictError extends HttpError {
  constructor(message = "Already exists") {
    super(409, message);
  }
}

/** Shape of every error response body. */
export interface ErrorResponse {
  message: string;
  details?: unknown;
}
