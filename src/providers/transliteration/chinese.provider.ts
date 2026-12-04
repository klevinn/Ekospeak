import { pinyin } from "pinyin-pro";

import type { TransliterationResult } from "../../transliteration/types.js";

export function transliterateChinese(text: string): TransliterationResult {
  const normalizedText = text.trim();

  if (!normalizedText) {
    throw new Error("Chinese transliteration requires non-empty text.");
  }

  const transliteratedText = pinyin(normalizedText, {
    toneType: "symbol",
  });

  return {
    language: "ZH",
    system: "Hanyu Pinyin",
    originalText: normalizedText,
    transliteratedText,
  };
}
