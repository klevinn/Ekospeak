export type TranslationStyle = "natural";

export type TranslationTone = "formal" | "casual" | "friendly" | "professional";

export type TranslationRefinement =
  | {
      type: "tone";
      tone: TranslationTone;
    }
  | {
      type: "custom";
      instruction: string;
    };

export interface TranslationRequest {
  text: string;
  targetLanguage: string;
  sourceLanguage?: string;
  context?: string;
}

export type TranslationProvider = "deepl" | "mymemory";

export interface TranslationResult {
  style: TranslationStyle;
  translatedText: string;
  detectedSourceLanguage?: string;
  provider?: TranslationProvider;
  contextApplied?: boolean;
}

export interface TranslationFailure {
  style: TranslationStyle;
  error: string;
}

export interface TranslationAlternativesResult {
  translations: TranslationResult[];
  failures: TranslationFailure[];
}

export interface WordTranslation {
  originalWord: string;
  translatedWord: string;
}

export interface WordBreakdownRequest {
  text: string;
  targetLanguage: string;
  sourceLanguage?: string;
}

export interface WordBreakdownResult {
  words: WordTranslation[];
  detectedSourceLanguage?: string;
}
