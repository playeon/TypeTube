export class TypeTubeError extends Error {
  public code: string;
  public statusCode: number;
  public details?: any;

  constructor(message: string, code = "UNKNOWN_ERROR", statusCode = 500, details?: any) {
    super(message);
    this.name = "TypeTubeError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, TypeTubeError.prototype);
  }
}
