export class TypeTubeError extends Error {
    code;
    statusCode;
    details;
    constructor(message, code = "UNKNOWN_ERROR", statusCode = 500, details) {
        super(message);
        this.name = "TypeTubeError";
        this.code = code;
        this.statusCode = statusCode;
        this.details = details;
        Object.setPrototypeOf(this, TypeTubeError.prototype);
    }
}
//# sourceMappingURL=errors.js.map