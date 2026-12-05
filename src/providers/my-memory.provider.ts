import type {
  TranslationRequest,
  TranslationResult,
} from "../translation/types.js";

interface MyMemoryResponse {
  responseStatus: number;
  responseDetails?: string;
  responseData?: {
    translatedText?: string;
  };
}

const REQUEST_TIMEOUT_MS = 15_000;

export async function translateText(
  request: TranslationRequest,
): Promise<TranslationResult> {
  const { text, targetLanguage } = request;

  if (!text.trim()) {
    throw new Error("Text cannot be empty.");
  }

  const params = new URLSearchParams({
    q: text,
    langpair: `${request.sourceLanguage ?? "autodetect"}|${targetLanguage}`,
  });

  const response = await fetch(
    `https://api.mymemory.translated.net/get?${params}`,
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );

  if (!response.ok) {
    throw new Error("Translation provider is unavailable.");
  }

  const data = (await response.json()) as MyMemoryResponse;

  if (data.responseStatus !== 200 || !data.responseData?.translatedText) {
    throw new Error(data.responseDetails ?? "Translation failed.");
  }

  return {
    style: "natural",
    translatedText: data.responseData.translatedText,
    provider: "mymemory",
    contextApplied: false,
  };
}
