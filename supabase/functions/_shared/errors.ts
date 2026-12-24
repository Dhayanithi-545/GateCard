// Error type mapped to safe JSON responses. Messages here are shown to clients,
// so they must never contain provider responses, keys or stack traces.

export type ErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden_origin"
  | "turnstile_failed"
  | "not_found"
  | "method_not_allowed"
  | "payload_too_large"
  | "unsupported_media_type"
  | "rate_limited"
  | "not_configured"
  | "upstream_unavailable"
  | "upstream_invalid_output"
  | "timeout"
  | "internal";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden_origin: 403,
  turnstile_failed: 403,
  not_found: 404,
  method_not_allowed: 405,
  payload_too_large: 413,
  unsupported_media_type: 415,
  rate_limited: 429,
  not_configured: 503,
  upstream_unavailable: 503,
  upstream_invalid_output: 502,
  timeout: 504,
  internal: 500,
};

export class HttpError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message: string, readonly retryAfterS?: number, readonly details?: string[]) {
    super(message);
    this.status = STATUS[code];
  }
}

/** Raised by provider adapters. Never surfaced verbatim to the client. */
export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly kind: "rate_limited" | "auth" | "bad_request" | "server" | "timeout" | "network" | "invalid_output",
    message: string,
    readonly retryAfterS?: number,
  ) {
    super(message);
  }
}
