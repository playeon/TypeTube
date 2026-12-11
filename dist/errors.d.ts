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
export declare class TypeTubeError extends Error {
    code: string;
    statusCode: number;
    details?: any;
    /** Seconds to wait before retrying, present on 429 (RATE_LIMIT_EXCEEDED / QUOTA_EXCEEDED). */
    retryAfter?: number;
    /** Rate-limit snapshot parsed from response headers, when available. */
    rateLimit?: RateLimitInfo;
    constructor(message: string, code?: string, statusCode?: number, details?: any);
    /** True when the server throttled this request (HTTP 429). */
    get isRateLimited(): boolean;
}
//# sourceMappingURL=errors.d.ts.map