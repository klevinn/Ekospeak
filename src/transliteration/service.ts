import type {
  TransliterationRequest,
  TransliterationResult,
} from "./types.js";

import { getTransliterationProvider } from "./registry.js";

export async function transliterate(
  request: TransliterationRequest,
): Promise<TransliterationResult> {
  const text = request.text.trim();

  if (!text) {
    throw new Error("Please provide text to transliterate.");
  }

  const provider = getTransliterationProvider(request.language);

  return await provider({
    ...request,
    text,
  });
}