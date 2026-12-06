import type {
  TranslationRequest,
  TranslationResult,
} from "../translation/types.js";

import { TranslationError } from "../translation/errors.js";

interface MyMemoryResponse {
  responseStatus: number;
  responseDetails?: string;
  responseData?: {
    translatedText?: string;
  };
}

const REQUEST_TIMEOUT_MS = 15_000;

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

function createApiError(status: number): TranslationError {
  if (status === 429) {
    return new TranslationError(
      "RATE_LIMITED",
      "MyMemory rate limit exceeded.",
    );
  }

  if (status >= 500) {
    return new TranslationError(
      "PROVIDER_UNAVAILABLE",
      "MyMemory is temporarily unavailable.",
    );
  }

  return new TranslationError(
    "UNKNOWN_ERROR",
    `MyMemory returned an unexpected status code: ${status}.`,
  );
}

function validateResponse(data: unknown): string {
  if (typeof data !== "object" || data === null) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "MyMemory returned an invalid response.",
    );
  }

  const response = data as Record<string, unknown>;

  if (typeof response.responseStatus !== "number") {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "MyMemory returned an invalid response status.",
    );
  }

  if (response.responseStatus !== 200) {
    if (response.responseStatus === 429) {
      throw new TranslationError(
        "RATE_LIMITED",
        "MyMemory rate limit exceeded.",
      );
    }

    throw new TranslationError(
      "PROVIDER_UNAVAILABLE",
      typeof response.responseDetails === "string"
        ? response.responseDetails
        : "MyMemory could not complete the translation.",
    );
  }

  if (
    typeof response.responseData !== "object" ||
    response.responseData === null
  ) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "MyMemory returned an invalid translation result.",
    );
  }

  const responseData = response.responseData as Record<string, unknown>;

  if (
    typeof responseData.translatedText !== "string" ||
    !responseData.translatedText.trim()
  ) {
    throw new TranslationError(
      "EMPTY_TRANSLATION",
      "MyMemory returned an empty translation.",
    );
  }

  return responseData.translatedText;
}

export async function translateText(
  request: TranslationRequest,
): Promise<TranslationResult> {
  const { text, targetLanguage } = request;

  if (!text.trim()) {
    throw new TranslationError("INVALID_INPUT", "Text cannot be empty.");
  }

  const params = new URLSearchParams({
    q: text,
    langpair: `${request.sourceLanguage ?? "autodetect"}|${targetLanguage}`,
  });

  let response: Response;

  try {
    response = await fetch(
      `https://api.mymemory.translated.net/get?${params}`,
      {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new TranslationError(
        "REQUEST_TIMEOUT",
        "MyMemory request timed out.",
        { cause: error },
      );
    }

    throw new TranslationError(
      "NETWORK_ERROR",
      "Could not connect to MyMemory.",
      { cause: error },
    );
  }

  if (!response.ok) {
    throw createApiError(response.status);
  }

  let data: unknown;

  try {
    data = await response.json();
  } catch (error) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "MyMemory returned an invalid response.",
      { cause: error },
    );
  }

  const translatedText = validateResponse(data);

  return {
    style: "natural",
    translatedText,
    provider: "mymemory",
    contextApplied: false,
  };
}
