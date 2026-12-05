import type { WordBreakdownRequest } from "../translation/types.js";

import { TranslationError } from "../translation/errors.js";

interface DeepLWordResponse {
  translations?: {
    text: string;
    detected_source_language?: string;
  }[];
}

const REQUEST_TIMEOUT_MS = 15_000;
const WORDS_PER_BATCH = 50;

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
    throw new TranslationError("NETWORK_ERROR", "Could not connect to DeepL.", {
      cause: error,
    });
  }

  if (!response.ok) {
    throw createApiError(response.status);
  }

  try {
    return (await response.json()) as DeepLWordResponse;
  } catch (error) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "DeepL returned an invalid response.",
      { cause: error },
    );
  }
}

export async function translateWordsWithDeepL(
  words: string[],
  request: WordBreakdownRequest,
): Promise<{
  translatedWords: string[];
  detectedSourceLanguage?: string;
}> {
  if (words.length === 0) {
    throw new TranslationError(
      "INVALID_INPUT",
      "There are no words to translate.",
    );
  }

  const translatedWords: string[] = [];
  let detectedSourceLanguage: string | undefined;

  for (let index = 0; index < words.length; index += WORDS_PER_BATCH) {
    const batch = words.slice(index, index + WORDS_PER_BATCH);

    const result = await translateWordBatch(batch, request);
    const translations = result.translations;

    if (!translations || translations.length !== batch.length) {
      throw new TranslationError(
        "EMPTY_TRANSLATION",
        "DeepL returned an incomplete word breakdown.",
      );
    }

    for (const translation of translations) {
      if (!translation.text) {
        throw new TranslationError(
          "EMPTY_TRANSLATION",
          "DeepL returned an empty word translation.",
        );
      }

      translatedWords.push(translation.text);

      detectedSourceLanguage ??= translation.detected_source_language;
    }
  }

  return {
    translatedWords,
    detectedSourceLanguage,
  };
}
