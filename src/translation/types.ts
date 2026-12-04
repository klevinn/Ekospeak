export type TranslationStyle = "literal" | "natural" | "contextual";

export type TranslationTone = "formal" | "casual" | "friendly" | "professional";

// A refinement is either one of the preset tones or a free-text instruction.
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
