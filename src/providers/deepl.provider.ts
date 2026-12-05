import type {
  TranslationRequest,
  TranslationResult,
  TranslationStyle,
  TranslationTone,
} from "../translation/types.js";

import { TranslationError } from "../translation/errors.js";

interface DeepLResponse {
  translations?: {
    detected_source_language: string;
    text: string;
  }[];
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

  if (!request.text.trim()) {
    throw new TranslationError("INVALID_INPUT", "Text cannot be empty.");
  }

  if (customInstruction !== undefined) {
    const instruction = customInstruction.trim();

    if (!instruction) {
      throw new TranslationError(
        "INVALID_INPUT",
        "Custom instructions cannot be empty.",
      );
    }

    if (instruction.length > 300) {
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
      ...(customInstruction ? [customInstruction.trim()] : []),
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
    throw new TranslationError("NETWORK_ERROR", "Could not connect to DeepL.", {
      cause: error,
    });
  }

  if (!response.ok) {
    throw createApiError(response.status);
  }

  let data: DeepLResponse;

  try {
    data = (await response.json()) as DeepLResponse;
  } catch (error) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "DeepL returned an invalid response.",
      { cause: error },
    );
  }

  const translation = data.translations?.[0];

  if (!translation?.text) {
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
