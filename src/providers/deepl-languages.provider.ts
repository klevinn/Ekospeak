import { TranslationError } from "../translation/errors.js";

export interface DeepLLanguage {
  lang: string;
  name: string;
  usable_as_source: boolean;
  usable_as_target: boolean;
}

const DEEPL_API_URL = "https://api-free.deepl.com/v3/languages";
const REQUEST_TIMEOUT_MS = 15_000;
const CACHE_DURATION_MS = 24 * 60 * 60 * 1000;

let cachedLanguages: DeepLLanguage[] | null = null;
let cacheExpiry = 0;

let inFlightRequest: Promise<DeepLLanguage[]> | null = null;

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

function isDeepLLanguage(value: unknown): value is DeepLLanguage {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const language = value as Record<string, unknown>;

  return (
    typeof language.lang === "string" &&
    language.lang.trim().length > 0 &&
    typeof language.name === "string" &&
    language.name.trim().length > 0 &&
    typeof language.usable_as_source === "boolean" &&
    typeof language.usable_as_target === "boolean"
  );
}

function validateLanguageResponse(data: unknown): DeepLLanguage[] {
  if (!Array.isArray(data) || !data.every(isDeepLLanguage)) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "DeepL returned an invalid language list.",
    );
  }

  if (data.length === 0) {
    throw new TranslationError(
      "UNKNOWN_ERROR",
      "DeepL returned an empty language list.",
    );
  }

  return data;
}

async function fetchSupportedLanguages(): Promise<DeepLLanguage[]> {
  const apiKey = process.env.DEEPL_API_KEY;

  if (!apiKey) {
    throw new TranslationError(
      "AUTHENTICATION_FAILED",
      "DEEPL_API_KEY is missing.",
    );
  }

  let response: Response;

  try {
    response = await fetch(`${DEEPL_API_URL}?resource=translate_text`, {
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new TranslationError(
        "REQUEST_TIMEOUT",
        "DeepL language request timed out.",
        { cause: error },
      );
    }

    throw new TranslationError(
      "NETWORK_ERROR",
      "Could not retrieve supported languages from DeepL.",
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
      "DeepL returned an invalid language response.",
      { cause: error },
    );
  }

  return validateLanguageResponse(data);
}

async function getSupportedLanguages(): Promise<DeepLLanguage[]> {
  // Return the cache immediately while it is still valid.
  if (cachedLanguages && Date.now() < cacheExpiry) {
    return cachedLanguages;
  }

  // Share an existing request instead of making duplicate API calls.
  if (inFlightRequest) {
    return inFlightRequest;
  }

  const request = (async (): Promise<DeepLLanguage[]> => {
    try {
      const languages = await fetchSupportedLanguages();

      // Only cache a successfully validated response.
      cachedLanguages = languages;
      cacheExpiry = Date.now() + CACHE_DURATION_MS;

      return languages;
    } catch (error) {
      // Fall back to the last successfully verified language list.
      if (cachedLanguages) {
        console.warn(
          "Could not refresh DeepL languages. Using the last known valid cache.",
          error,
        );

        return cachedLanguages;
      }

      throw error;
    }
  })();

  inFlightRequest = request;

  try {
    return await request;
  } finally {
    // Only clear the request that this invocation created.
    if (inFlightRequest === request) {
      inFlightRequest = null;
    }
  }
}

export async function getSupportedTargetLanguages(): Promise<DeepLLanguage[]> {
  const languages = await getSupportedLanguages();

  return languages.filter((language) => language.usable_as_target);
}

export async function isSupportedTargetLanguage(
  languageCode: string,
): Promise<boolean> {
  const languages = await getSupportedLanguages();

  return languages.some(
    (language) =>
      language.usable_as_target &&
      language.lang.toUpperCase() === languageCode.trim().toUpperCase(),
  );
}

export async function isSupportedSourceLanguage(
  languageCode: string,
): Promise<boolean> {
  const languages = await getSupportedLanguages();

  return languages.some(
    (language) =>
      language.usable_as_source &&
      language.lang.toUpperCase() === languageCode.trim().toUpperCase(),
  );
}
