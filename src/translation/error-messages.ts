import { TranslationError } from "./errors.js";

export function getTranslationErrorMessage(error: unknown): string {
  if (!(error instanceof TranslationError)) {
    return "I couldn't translate that just now. Please try again.";
  }

  switch (error.code) {
    case "INVALID_INPUT":
      return "Please check the text and target language, then try again.";

    case "UNSUPPORTED_LANGUAGE":
      return "I can't translate into that language yet. Try another one.";

    case "MISSING_CONTEXT":
      return "Please provide context or leave the context option empty.";

    case "TEXT_TOO_LONG":
      return "That text is too long. Shorten it and try again.";

    case "CONTEXT_TOO_LONG":
      return "That context is too long. Shorten it and try again.";

    case "AUTHENTICATION_FAILED":
      return "The translation service is temporarily unavailable. Please try again later.";

    case "RATE_LIMITED":
      return "You're sending requests too quickly. Wait a moment, then try again.";

    case "QUOTA_EXCEEDED":
      return "The translation service has reached its usage limit. Please try again later.";

    case "PROVIDER_UNAVAILABLE":
      return "The translation service is unavailable right now. Please try again later.";

    case "NETWORK_ERROR":
      return "I couldn't connect to the translation service. Please try again.";

    case "EMPTY_TRANSLATION":
      return "The translation service returned an empty translation. Please try again.";

    default:
      return "I couldn't translate that just now. Please try again.";
  }
}
