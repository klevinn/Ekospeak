import { TranslationError } from "./translation.errors.js";

export function getTranslationErrorMessage(error: unknown): string {
  if (!(error instanceof TranslationError)) {
    return "Something went wrong while translating. Please try again.";
  }

  switch (error.code) {
    case "INVALID_INPUT":
      return "Please check your translation input and try again.";

    case "UNSUPPORTED_LANGUAGE":
      return "That target language isn't supported. Please try another language.";

    case "MISSING_CONTEXT":
      return "Please provide context for contextual translation.";

    case "TEXT_TOO_LONG":
      return "Your text is too long. Please shorten it and try again.";

    case "CONTEXT_TOO_LONG":
      return "Your context is too long. Please shorten it and try again.";

    case "AUTHENTICATION_FAILED":
      return "The translation service is temporarily unavailable.";

    case "RATE_LIMITED":
      return "Too many translation requests. Please wait a moment and try again.";

    case "QUOTA_EXCEEDED":
      return "The translation service has reached its usage limit. Please try again later.";

    case "PROVIDER_UNAVAILABLE":
      return "The translation service is currently unavailable. Please try again later.";

    case "NETWORK_ERROR":
      return "Couldn't connect to the translation service. Please try again.";

    case "EMPTY_TRANSLATION":
      return "The translation service returned an empty result. Please try again.";

    default:
      return "Something went wrong while translating. Please try again.";
  }
}
