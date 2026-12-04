import { transliterate as transliterateText } from "transliteration";

import type {
  TransliterationRequest,
  TransliterationResult,
} from "../../transliteration/types.js";

export function transliterateGeneral(
  request: TransliterationRequest,
): TransliterationResult {
  const normalizedText = request.text.trim();

  if (!normalizedText) {
    throw new Error("Text to transliterate cannot be empty.");
  }

  const transliteratedText = transliterateText(normalizedText, {
    trim: true,
    unknown: "?",
  });

  return {
    language: request.language,
    system: "General transliteration",
    originalText: normalizedText,
    transliteratedText,
  };
}
