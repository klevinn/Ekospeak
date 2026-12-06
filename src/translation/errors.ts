export type TranslationErrorCode =
  | "INVALID_INPUT"
  | "UNSUPPORTED_LANGUAGE"
  | "MISSING_CONTEXT"
  | "TEXT_TOO_LONG"
  | "CONTEXT_TOO_LONG"
  | "AUTHENTICATION_FAILED"
  | "RATE_LIMITED"
  | "PROVIDER_UNAVAILABLE"
  | "NETWORK_ERROR"
  | "REQUEST_TIMEOUT"
  | "EMPTY_TRANSLATION"
  | "QUOTA_EXCEEDED"
  | "UNKNOWN_ERROR";

export class TranslationError extends Error {
  constructor(
    public readonly code: TranslationErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "TranslationError";
  }
}
