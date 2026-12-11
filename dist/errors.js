export class TypeTubeError extends Error {
    code;
    statusCode;
    details;
    /** Seconds to wait before retrying, present on 429 (RATE_LIMIT_EXCEEDED / QUOTA_EXCEEDED). */
    retryAfter;
    /** Rate-limit snapshot parsed from response headers, when available. */
    rateLimit;
    constructor(message, code = "UNKNOWN_ERROR", statusCode = 500, details) {
        super(message);
        this.name = "TypeTubeError";
        this.code = code;
        this.statusCode = statusCode;
        this.details = details;
        Object.setPrototypeOf(this, TypeTubeError.prototype);
    }
    /** True when the server throttled this request (HTTP 429). */
    get isRateLimited() {
        return this.statusCode === 429;
    }
}
//# sourceMappingURL=errors.js.map