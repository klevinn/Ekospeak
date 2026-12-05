import type {
  TranslationRequest,
  TranslationResult,
  TranslationStyle,
  TranslationTone,
  TranslationRefinement,
  TranslationAlternativesResult,
} from "./types.js";

import {
  translateWithDeepL,
  supportsCustomInstructions,
} from "../providers/deepl.provider.js";

import { translateText as translateWithMyMemory } from "../providers/my-memory.provider.js";

import { validateTranslationRequest } from "./validation.js";
import { TranslationError } from "./errors.js";

const STYLES: TranslationStyle[] = ["natural"];

function shouldAttemptFallback(error: unknown): boolean {
  if (!(error instanceof TranslationError)) {
    return false;
  }

  return ["NETWORK_ERROR", "PROVIDER_UNAVAILABLE", "RATE_LIMITED"].includes(
    error.code,
  );
}

export async function translate(
  request: TranslationRequest,
): Promise<TranslationResult> {
  await validateTranslationRequest(request);

  let deeplError: unknown;

  try {
    const result = await translateWithDeepL(request);

    return {
      ...result,
      provider: "deepl",
      contextApplied: Boolean(request.context?.trim()),
    };
  } catch (error) {
    deeplError = error;

    if (!shouldAttemptFallback(error)) {
      throw error;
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
          [deeplError, myMemoryError],
          "DeepL and MyMemory translation attempts failed.",
        ),
      },
    );
  }
}

export async function translateStyle(
  request: TranslationRequest,
  style: TranslationStyle,
): Promise<TranslationResult> {
  await validateTranslationRequest(request);

  return translateWithDeepL(request, style);
}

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

export async function refineTranslation(
  request: TranslationRequest,
  refinement: TranslationRefinement,
): Promise<TranslationResult> {
  await validateTranslationRequest(request);

  if (!supportsCustomInstructions(request.targetLanguage)) {
    throw new TranslationError(
      "INVALID_INPUT",
      "Translation refinement is not supported for this target language.",
    );
  }

  if (refinement.type === "tone") {
    return translateWithDeepL(request, "natural", refinement.tone);
  }

  return translateWithDeepL(
    request,
    "natural",
    undefined,
    refinement.instruction,
  );
}
