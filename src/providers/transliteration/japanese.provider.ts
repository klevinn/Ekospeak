import Kuroshiro from "kuroshiro";
import KuromojiAnalyzer from "kuroshiro-analyzer-kuromoji";

import type { TransliterationResult } from "../../transliteration/types.js";

const kuroshiro = new Kuroshiro();

let initializationPromise: Promise<void> | null = null;

async function initializeKuroshiro(): Promise<void> {
  if (!initializationPromise) {
    initializationPromise = kuroshiro
      .init(new KuromojiAnalyzer())
      .catch((error: unknown) => {
        initializationPromise = null;
        throw error;
      });
  }

  await initializationPromise;
}

export async function transliterateJapanese(
  text: string,
): Promise<TransliterationResult> {
  const normalizedText = text.trim();

  if (!normalizedText) {
    throw new Error("Japanese transliteration requires non-empty text.");
  }

  await initializeKuroshiro();

  const transliteratedText = await kuroshiro.convert(normalizedText, {
    to: "romaji",
    romajiSystem: "hepburn",
  });

  return {
    language: "JA",
    system: "Romaji",
    originalText: normalizedText,
    transliteratedText,
  };
}
