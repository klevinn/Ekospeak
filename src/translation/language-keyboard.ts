
import { InlineKeyboard } from "grammy";
import type { DeepLLanguage } from "../providers/deepl-languages.provider.js";

const COMMON_LANGUAGE_CODES = [
  "ES", "JA", "FR", "KO", "DE",
  "ZH", "IT", "PT-BR", "RU", "NL",
];

const LANGUAGES_PER_PAGE = 8;

export function buildCommonLanguageKeyboard(
  languages: DeepLLanguage[],
): InlineKeyboard {
  const keyboard = new InlineKeyboard();

  const commonLanguages = COMMON_LANGUAGE_CODES
    .map((code) =>
      languages.find(
        (language) => language.lang.toUpperCase() === code,
      ),
    )
    .filter((language): language is DeepLLanguage => Boolean(language));

  commonLanguages.forEach((language, index) => {
    keyboard.text(language.name, `language:${language.lang}`);

    if (index % 2 === 1) keyboard.row();
  });

  keyboard
    .text("🌐 More languages", "languages:0")
    .row()
    .text("❔ Help", "show_help");

  return keyboard;
}

export function buildLanguagePageKeyboard(
  languages: DeepLLanguage[],
  page: number,
): InlineKeyboard {
  const totalPages = Math.ceil(languages.length / LANGUAGES_PER_PAGE);
  const safePage = Math.max(0, Math.min(page, totalPages - 1));

  const startIndex = safePage * LANGUAGES_PER_PAGE;
  const pageLanguages = languages.slice(
    startIndex,
    startIndex + LANGUAGES_PER_PAGE,
  );

  const keyboard = new InlineKeyboard();

  pageLanguages.forEach((language, index) => {
    keyboard.text(language.name, `language:${language.lang}`);

    if (index % 2 === 1) keyboard.row();
  });

  if (safePage > 0) {
    keyboard.text("⬅️ Previous", `languages:${safePage - 1}`);
  }

  if (safePage < totalPages - 1) {
    keyboard.text("Next ➡️", `languages:${safePage + 1}`);
  }

  keyboard
    .row()
    .text("⬅️ Back", "language_menu");

  return keyboard;
}

export function buildLanguageConfirmationKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("🌐 Change language", "language_menu")
    .text("✅ Done", "close_menu");
}
