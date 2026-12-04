import korean from "@romanize/korean";

const { romanize } = korean;

import type { TransliterationResult } from "../../transliteration/types.js";

export function transliterateKorean(text: string): TransliterationResult {
  const normalizedText = text.trim();

  if (!normalizedText) {
    throw new Error("Korean transliteration requires non-empty text.");
  }

  const transliteratedText = romanize(normalizedText);

  return {
    language: "KO",
    system: "Romanization",
    originalText: normalizedText,
    transliteratedText,
  };
}
