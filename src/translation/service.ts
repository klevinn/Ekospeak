import type {
  TranslationRequest,
  TranslationResult,
  TranslationStyle,
  TranslationAlternativesResult,
} from "./types.js";

import { translateWithDeepL } from "../providers/deepl.provider.js";
import { translateText as translateWithMyMemory } from "../providers/my-memory.provider.js";
import { validateTranslationRequest } from "./validation.js";
import { TranslationError } from "./errors.js";

const STYLES: TranslationStyle[] = ["literal", "natural", "contextual"];

// Decide whether a DeepL error justifies trying another provider
function shouldAttemptFallback(error: unknown): boolean {
  if (!(error instanceof TranslationError)) {
    return false;
  }

  return ["NETWORK_ERROR", "PROVIDER_UNAVAILABLE", "RATE_LIMITED"].includes(
    error.code,
  );
}

// Single translation with provider fallback
export async function translate(
  request: TranslationRequest,
): Promise<TranslationResult> {
  await validateTranslationRequest(request);

  try {
    return await translateWithDeepL(request);
  } catch (deeplError) {
    if (!shouldAttemptFallback(deeplError)) {
      throw deeplError;
    }

    console.warn("DeepL temporarily failed. Attempting MyMemory fallback.");
  }

  try {
    return await translateWithMyMemory(request);
  } catch (myMemoryError) {
    throw new TranslationError(
      "PROVIDER_UNAVAILABLE",
      "All translation providers failed.",
      {
        cause: new AggregateError(
          [myMemoryError],
          "DeepL and MyMemory translation attempts failed.",
        ),
      },
    );
  }
}

// Generate one specific translation style without requesting all alternatives
export async function translateStyle(
  request: TranslationRequest,
  style: TranslationStyle,
): Promise<TranslationResult> {
  await validateTranslationRequest(request);

  return translateWithDeepL(request, style);
}

// Generate multiple translation styles
export async function translateAllStyles(
  request: TranslationRequest,
): Promise<TranslationAlternativesResult> {
  await validateTranslationRequest(request);

  const results = await Promise.allSettled(
    STYLES.map((style) => translateWithDeepL(request, style)),
  );

  const translations: TranslationResult[] = [];
  const failures: TranslationAlternativesResult["failures"] = [];

  results.forEach((result, index) => {
    const style = STYLES[index];

    if (!style) {
      return;
    }

    if (result.status === "fulfilled") {
      translations.push(result.value);
    } else {
      const error =
        result.reason instanceof TranslationError
          ? result.reason.message
          : "An unexpected translation error occurred.";

      failures.push({
        style,
        error,
      });
    }
  });

  return {
    translations,
    failures,
  };
}
