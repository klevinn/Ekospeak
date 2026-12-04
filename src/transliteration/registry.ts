import type {
  TransliterationLanguage,
  TransliterationProvider,
} from "./types.js";

import { transliterateJapanese } from "../providers/transliteration/japanese.provider.js";
import { transliterateChinese } from "../providers/transliteration/chinese.provider.js";
import { transliterateGeneral } from "../providers/transliteration/general.provider.js";
import { transliterateKorean } from "../providers/transliteration/korean.provider.js";

/**
 * Specialist providers take priority over the general provider.
 */
const specialistProviders: Partial<
  Record<TransliterationLanguage, TransliterationProvider>
> = {
  JA: ({ text }) => transliterateJapanese(text),
  ZH: ({ text }) => transliterateChinese(text),
  KO: ({ text }) => transliterateKorean(text),
};

/**
 * Returns the specialist provider when available.
 * Otherwise, falls back to general transliteration.
 */
export function getTransliterationProvider(
  language: TransliterationLanguage,
): TransliterationProvider {
  return specialistProviders[language] ?? transliterateGeneral;
}