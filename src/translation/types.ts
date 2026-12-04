
export type TranslationStyle = "literal" | "natural" | "contextual";

export interface TranslationRequest {
  text: string;
  targetLanguage: string;
  sourceLanguage?: string;
  context?: string;
}

export interface TranslationResult {
  style: TranslationStyle;
  translatedText: string;
  detectedSourceLanguage?: string;
}

export interface TranslationFailure {
  style: TranslationStyle;
  error: string;
}

export interface TranslationAlternativesResult {
  translations: TranslationResult[];
  failures: TranslationFailure[];
}
