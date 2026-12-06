import type {
  TranslationRequest,
  TranslationResult,
  TranslationStyle,
  TranslationTone,
} from "../translation/types.js";

import { TranslationError } from "../translation/errors.js";

interface DeepLTranslation {
  detected_source_language?: string;
  text: string;
}

interface DeepLResponse {
  translations: DeepLTranslation[];
}

const REQUEST_TIMEOUT_MS = 15_000;

const STYLE_INSTRUCTIONS: Record<TranslationStyle, string> = {
  natural:
    "Produce a fluent, natural translation that sounds like it was originally written by a native speaker. Preserve the original meaning, tone and intent. Adapt idioms, expressions and sentence structure where necessary to make the translation sound natural in the target language.",
};

const TONE_INSTRUCTIONS: Record<TranslationTone, string> = {
  formal:
    "Use a formal and polite tone. Prefer respectful wording and avoid slang or overly casual expressions.",

  casual:
    "Use a relaxed, conversational tone. Prefer natural everyday wording without sounding overly informal.",

  friendly:
    "Use a warm, approachable and friendly tone. Keep the wording natural and personable without changing the original meaning.",

  professional:
    "Use a clear, polished and professional tone suitable for workplace or academic communication. Avoid unnecessary jargon.",
};

const CUSTOM_INSTRUCTION_LANGUAGES = new Set([
  "de",
  "en",
  "es",
  "fr",
  "it",
  "ja",
  "ko",
  "zh",
]);

export function supportsCustomInstructions(targetLanguage: string): boolean {
  const baseLanguage = targetLanguage.toLowerCase().split("-")[0] ?? "";

  return CUSTOM_INSTRUCTION_LANGUAGES.has(baseLanguage);
}

function isTranslationStyle(value: unknown): value is TranslationStyle {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(STYLE_INSTRUCTIONS, value)
  );
}

function isTranslationTone(value: unknown): value is TranslationTone {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(TONE_INSTRUCTIONS, value)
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

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

function validateTranslationResponse(data: unknown): DeepLResponse {
  if (typeof data !== "object" || data === null) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "DeepL returned an invalid response.",
    );
  }

  const response = data as Record<string, unknown>;

  if (
    !Array.isArray(response.translations) ||
    response.translations.length !== 1
  ) {
    throw new TranslationError(
      "EMPTY_TRANSLATION",
      "DeepL returned an empty or unexpected translation response.",
    );
  }

  const translation = response.translations[0];

  if (typeof translation !== "object" || translation === null) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "DeepL returned an invalid translation entry.",
    );
  }

  const entry = translation as Record<string, unknown>;

  if (typeof entry.text !== "string" || !entry.text.trim()) {
    throw new TranslationError(
      "EMPTY_TRANSLATION",
      "DeepL returned an empty translation.",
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

  return {
    translations: [
      {
        text: entry.text,
        detected_source_language: entry.detected_source_language as
          | string
          | undefined,
      },
    ],
  };
}

export async function translateWithDeepL(
  request: TranslationRequest,
  style: TranslationStyle = "natural",
  tone?: TranslationTone,
  customInstruction?: string,
): Promise<TranslationResult> {
  const apiKey = process.env.DEEPL_API_KEY;

  if (!apiKey) {
    throw new TranslationError(
      "AUTHENTICATION_FAILED",
      "DEEPL_API_KEY is missing.",
    );
  }

  if (!isTranslationStyle(style)) {
    throw new TranslationError("INVALID_INPUT", "Invalid translation style.");
  }

  if (tone !== undefined && !isTranslationTone(tone)) {
    throw new TranslationError("INVALID_INPUT", "Invalid translation tone.");
  }

  let validatedCustomInstruction: string | undefined;

  if (customInstruction !== undefined) {
    if (typeof customInstruction !== "string") {
      throw new TranslationError(
        "INVALID_INPUT",
        "Custom instructions must be a string.",
      );
    }

    validatedCustomInstruction = customInstruction.trim();

    if (!validatedCustomInstruction) {
      throw new TranslationError(
        "INVALID_INPUT",
        "Custom instructions cannot be empty.",
      );
    }

    if (validatedCustomInstruction.length > 300) {
      throw new TranslationError(
        "INVALID_INPUT",
        "Custom instructions cannot exceed 300 characters.",
      );
    }
  }

  const body: Record<string, unknown> = {
    text: [request.text],
    target_lang: request.targetLanguage.toUpperCase(),
  };

  if (supportsCustomInstructions(request.targetLanguage)) {
    body.custom_instructions = [
      STYLE_INSTRUCTIONS[style],
      ...(tone ? [TONE_INSTRUCTIONS[tone]] : []),
      ...(validatedCustomInstruction ? [validatedCustomInstruction] : []),
    ];
  }

  if (request.sourceLanguage) {
    body.source_lang = request.sourceLanguage.toUpperCase();
  }

  if (request.context?.trim()) {
    body.context = request.context.trim();
  }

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
        "DeepL request timed out.",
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

  const validatedResponse = validateTranslationResponse(data);
  const translation = validatedResponse.translations[0];

  if (!translation) {
    throw new TranslationError(
      "EMPTY_TRANSLATION",
      "DeepL returned an empty translation.",
    );
  }

  return {
    style,
    translatedText: translation.text,
    detectedSourceLanguage: translation.detected_source_language,
  };
}
