export type TransliterationLanguage =
  | "JA"
  | "ZH"
  | "KO"
  | "TA"
  | "HI"
  | "AR";

export interface TransliterationRequest {
  text: string;
  language: TransliterationLanguage;
}

export interface TransliterationResult {
  language: TransliterationLanguage;
  system: string;
  originalText: string;
  transliteratedText: string;
}

/**
 * Every provider accepts a complete request and returns
 * a standardised transliteration result.
 */
export type TransliterationProvider = (
  request: TransliterationRequest,
) => Promise<TransliterationResult> | TransliterationResult;