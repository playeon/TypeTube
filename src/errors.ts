export interface RateLimitInfo {
  /** Requests permitted per minute for this key, from X-RateLimit-Limit. */
  limit?: number;
  /** Requests remaining in the current minute window, from X-RateLimit-Remaining. */
  remaining?: number;
  /** Seconds until the minute window resets, from X-RateLimit-Reset. */
  reset?: number;
  /** Seconds to wait before retrying, from Retry-After / the error envelope. */
  retryAfter?: number;
}

export class TypeTubeError extends Error {
  public code: string;
  public statusCode: number;
  public details?: any;
  /** Seconds to wait before retrying, present on 429 (RATE_LIMIT_EXCEEDED / QUOTA_EXCEEDED). */
  public retryAfter?: number;
  /** Rate-limit snapshot parsed from response headers, when available. */
  public rateLimit?: RateLimitInfo;

  constructor(message: string, code = "UNKNOWN_ERROR", statusCode = 500, details?: any) {
    super(message);
    this.name = "TypeTubeError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, TypeTubeError.prototype);
  }

  /** True when the server throttled this request (HTTP 429). */
  get isRateLimited(): boolean {
    return this.statusCode === 429;
  }
}
