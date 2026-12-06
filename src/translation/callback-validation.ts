import type { TranslationTone } from "./types.js";

const SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LANGUAGE_CODE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;

const TONES = [
  "formal",
  "casual",
  "friendly",
  "professional",
] as const satisfies readonly TranslationTone[];

export type CallbackAction =
  | { type: "settings"; enabled: boolean }
  | { type: "wordbreakdown"; sessionId: string }
  | { type: "refine-menu"; sessionId: string }
  | { type: "refine-custom"; sessionId: string }
  | {
      type: "refine-tone";
      tone: TranslationTone;
      sessionId: string;
    }
  | { type: "language"; languageCode: string }
  | { type: "languages-page"; page: number }
  | { type: "language-menu" }
  | { type: "show-help" }
  | { type: "close-menu" };

export function isValidSessionId(value: string | undefined): value is string {
  return value !== undefined && SESSION_ID_PATTERN.test(value);
}

export function isValidLanguageCode(value: string): boolean {
  return LANGUAGE_CODE_PATTERN.test(value);
}

export function isTranslationTone(
  value: string | undefined,
): value is TranslationTone {
  return value !== undefined && TONES.some((tone) => tone === value);
}

export function parseCallbackData(data: string): CallbackAction | null {
  if (data === "language_menu") {
    return { type: "language-menu" };
  }

  if (data === "show_help") {
    return { type: "show-help" };
  }

  if (data === "close_menu") {
    return { type: "close-menu" };
  }

  const settingsMatch = /^settings:pronunciation:(on|off)$/.exec(data);

  if (settingsMatch) {
    return {
      type: "settings",
      enabled: settingsMatch[1] === "on",
    };
  }

  const wordBreakdownMatch =
    /^wordbreakdown:([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
      data,
    );

  if (wordBreakdownMatch) {
    return {
      type: "wordbreakdown",
      sessionId: wordBreakdownMatch[1],
    };
  }

  const refinementMatch =
    /^refine:(menu|custom):([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
      data,
    );

  if (refinementMatch) {
    return {
      type: refinementMatch[1] === "menu" ? "refine-menu" : "refine-custom",
      sessionId: refinementMatch[2],
    };
  }

  const toneMatch =
    /^refine:tone:(formal|casual|friendly|professional):([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
      data,
    );

  if (toneMatch && isTranslationTone(toneMatch[1])) {
    return {
      type: "refine-tone",
      tone: toneMatch[1],
      sessionId: toneMatch[2],
    };
  }

  const languageMatch = /^language:([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/.exec(
    data,
  );

  if (languageMatch) {
    return {
      type: "language",
      languageCode: languageMatch[1],
    };
  }

  const paginationMatch = /^languages:(0|[1-9]\d*)$/.exec(data);

  if (paginationMatch) {
    const page = Number(paginationMatch[1]);

    if (Number.isSafeInteger(page)) {
      return {
        type: "languages-page",
        page,
      };
    }
  }

  return null;
}
