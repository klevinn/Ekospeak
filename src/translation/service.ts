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

const MAX_DEEPL_RETRIES = 1;
const RETRY_DELAY_MS = 500;

function shouldRetry(error: unknown): boolean {
  if (!(error instanceof TranslationError)) {
    return false;
  }

  return ["NETWORK_ERROR", "REQUEST_TIMEOUT", "PROVIDER_UNAVAILABLE"].includes(
    error.code,
  );
}

function shouldAttemptFallback(error: unknown): boolean {
  if (!(error instanceof TranslationError)) {
    return false;
  }

  return [
    "NETWORK_ERROR",
    "REQUEST_TIMEOUT",
    "PROVIDER_UNAVAILABLE",
    "RATE_LIMITED",
  ].includes(error.code);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function logProviderFailure(provider: string, error: unknown): void {
  if (error instanceof TranslationError) {
    console.warn(`[${provider}] ${error.code}: ${error.message}`);

    return;
  }

  console.warn(`[${provider}] Unexpected provider error.`);
}

async function translateWithDeepLRetry(
  request: TranslationRequest,
  style: TranslationStyle = "natural",
  tone?: TranslationTone,
  customInstruction?: string,
): Promise<TranslationResult> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_DEEPL_RETRIES; attempt++) {
    try {
      return await translateWithDeepL(request, style, tone, customInstruction);
    } catch (error) {
      lastError = error;

      const retryAvailable = attempt < MAX_DEEPL_RETRIES;

      if (!retryAvailable || !shouldRetry(error)) {
        throw error;
      }

      logProviderFailure("DeepL", error);

      console.warn(
        `Retrying DeepL request (${attempt + 1}/${MAX_DEEPL_RETRIES}).`,
      );

      await wait(RETRY_DELAY_MS);
    }
  }

  throw lastError;
}

function addDeepLMetadata(
  result: TranslationResult,
  request: TranslationRequest,
): TranslationResult {
  return {
    ...result,
    provider: "deepl",
    contextApplied: Boolean(request.context?.trim()),
  };
}

export async function translate(
  request: TranslationRequest,
): Promise<TranslationResult> {
  await validateTranslationRequest(request);

  let deeplError: unknown;

  try {
    const result = await translateWithDeepLRetry(request);

    return addDeepLMetadata(result, request);
  } catch (error) {
    deeplError = error;

    if (!shouldAttemptFallback(error)) {
      throw error;
    }

    logProviderFailure("DeepL", error);

    console.warn(
      "DeepL failed after its retry policy. Attempting MyMemory fallback.",
    );
  }

  try {
    const result = await translateWithMyMemory(request);

    console.info("[Translation] MyMemory fallback completed successfully.");

    return result;
  } catch (myMemoryError) {
    logProviderFailure("MyMemory", myMemoryError);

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

  const result = await translateWithDeepLRetry(request, style);

  return addDeepLMetadata(result, request);
}

export async function translateAllStyles(
  request: TranslationRequest,
): Promise<TranslationAlternativesResult> {
  await validateTranslationRequest(request);

  const results = await Promise.allSettled(
    STYLES.map((style) => translateWithDeepLRetry(request, style)),
  );

  const translations: TranslationResult[] = [];
  const failures: TranslationAlternativesResult["failures"] = [];

  results.forEach((result, index) => {
    const style = STYLES[index];

    if (!style) {
      return;
    }

    if (result.status === "fulfilled") {
      translations.push(addDeepLMetadata(result.value, request));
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

  let result: TranslationResult;

  if (refinement.type === "tone") {
    result = await translateWithDeepLRetry(request, "natural", refinement.tone);
  } else {
    result = await translateWithDeepLRetry(
      request,
      "natural",
      undefined,
      refinement.instruction,
    );
  }

  return addDeepLMetadata(result, request);
}
