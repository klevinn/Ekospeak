import type { WordBreakdownRequest } from "../translation/types.js";

import { TranslationError } from "../translation/errors.js";

interface DeepLWordTranslation {
  text: string;
  detected_source_language?: string;
}

interface DeepLWordResponse {
  translations: DeepLWordTranslation[];
}

const REQUEST_TIMEOUT_MS = 15_000;
const WORDS_PER_BATCH = 50;

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

function createApiError(status: number): TranslationError {
  switch (status) {
    case 401:
    case 403:
      return new TranslationError(
        "AUTHENTICATION_FAILED",
        "DeepL authentication failed. Check your API credentials.",
      );

    case 429:
      return new TranslationError("RATE_LIMITED", "DeepL rate limit exceeded.");

    case 456:
      return new TranslationError(
        "QUOTA_EXCEEDED",
        "DeepL usage quota exceeded.",
      );

    default:
      if (status >= 500) {
        return new TranslationError(
          "PROVIDER_UNAVAILABLE",
          "DeepL is temporarily unavailable.",
        );
      }

      return new TranslationError(
        "UNKNOWN_ERROR",
        `DeepL returned an unexpected status code: ${status}.`,
      );
  }
}

function validateWordResponse(
  data: unknown,
  expectedCount: number,
): DeepLWordResponse {
  if (typeof data !== "object" || data === null) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "DeepL returned an invalid word breakdown response.",
    );
  }

  const response = data as Record<string, unknown>;

  if (!Array.isArray(response.translations)) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "DeepL returned an invalid word breakdown response.",
    );
  }

  if (response.translations.length !== expectedCount) {
    throw new TranslationError(
      "EMPTY_TRANSLATION",
      "DeepL returned an incomplete word breakdown.",
    );
  }

  const translations: DeepLWordTranslation[] = [];

  for (const item of response.translations) {
    if (typeof item !== "object" || item === null) {
      throw new TranslationError(
        "UNKNOWN_ERROR",
        "DeepL returned an invalid word translation entry.",
      );
    }

    const entry = item as Record<string, unknown>;

    if (typeof entry.text !== "string" || !entry.text.trim()) {
      throw new TranslationError(
        "EMPTY_TRANSLATION",
        "DeepL returned an empty word translation.",
      );
    }

    if (
      entry.detected_source_language !== undefined &&
      typeof entry.detected_source_language !== "string"
    ) {
      throw new TranslationError(
        "UNKNOWN_ERROR",
        "DeepL returned an invalid detected source language.",
      );
    }

    translations.push({
      text: entry.text,
      detected_source_language: entry.detected_source_language as
        | string
        | undefined,
    });
  }

  return { translations };
}

async function translateWordBatch(
  words: string[],
  request: WordBreakdownRequest,
): Promise<DeepLWordResponse> {
  const apiKey = process.env.DEEPL_API_KEY;

  if (!apiKey) {
    throw new TranslationError(
      "AUTHENTICATION_FAILED",
      "DEEPL_API_KEY is missing.",
    );
  }

  const body: Record<string, unknown> = {
    text: words,
    target_lang: request.targetLanguage.toUpperCase(),
  };

  if (request.sourceLanguage) {
    body.source_lang = request.sourceLanguage.toUpperCase();
  }

  // Deliberately omit context and custom instructions.
  // Each word must be translated independently.

  let response: Response;

  try {
    response = await fetch("https://api-free.deepl.com/v2/translate", {
      method: "POST",
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new TranslationError(
        "REQUEST_TIMEOUT",
        "DeepL word translation timed out.",
        { cause: error },
      );
    }

    throw new TranslationError("NETWORK_ERROR", "Could not connect to DeepL.", {
      cause: error,
    });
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
      "DeepL returned an invalid response.",
      { cause: error },
    );
  }

  return validateWordResponse(data, words.length);
}

export async function translateWordsWithDeepL(
  words: string[],
  request: WordBreakdownRequest,
): Promise<{
  translatedWords: string[];
  detectedSourceLanguage?: string;
}> {
  if (
    !Array.isArray(words) ||
    words.length === 0 ||
    !words.every((word) => typeof word === "string" && word.trim().length > 0)
  ) {
    throw new TranslationError(
      "INVALID_INPUT",
      "There are no valid words to translate.",
    );
  }

  const translatedWords: string[] = [];
  let detectedSourceLanguage: string | undefined;

  for (let index = 0; index < words.length; index += WORDS_PER_BATCH) {
    const batch = words.slice(index, index + WORDS_PER_BATCH);

    const result = await translateWordBatch(batch, request);

    for (const translation of result.translations) {
      translatedWords.push(translation.text);

      detectedSourceLanguage ??= translation.detected_source_language;
    }
  }

  return {
    translatedWords,
    detectedSourceLanguage,
  };
}
