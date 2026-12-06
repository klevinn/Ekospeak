import type { WordBreakdownRequest, WordBreakdownResult } from "./types.js";

import { tokenizeWords } from "./word-tokeniser.js";

import { translateWordsWithDeepL } from "../providers/word-breakdown.provider.js";

import { validateTranslationRequest } from "./validation.js";
import { TranslationError } from "./errors.js";

export async function getWordBreakdown(
  request: WordBreakdownRequest,
): Promise<WordBreakdownResult> {
  await validateTranslationRequest({
    text: request.text,
    targetLanguage: request.targetLanguage,
    sourceLanguage: request.sourceLanguage,
  });

  const originalWords = tokenizeWords(request.text, request.sourceLanguage);

  if (originalWords.length === 0) {
    throw new TranslationError(
      "INVALID_INPUT",
      "No translatable words were found.",
    );
  }

  const { translatedWords, detectedSourceLanguage } =
    await translateWordsWithDeepL(originalWords, request);

  // Ensure every original word has a corresponding translation.
  if (
    translatedWords.length !== originalWords.length ||
    !translatedWords.every(
      (word) => typeof word === "string" && word.trim().length > 0,
    )
  ) {
    throw new TranslationError(
      "EMPTY_TRANSLATION",
      "The word breakdown could not be completed.",
    );
  }

  return {
    words: originalWords.map((originalWord, index) => ({
      originalWord,
      translatedWord: translatedWords[index]!,
    })),
    detectedSourceLanguage,
  };
}
