import "dotenv/config";

import { Bot, InlineKeyboard, type Context } from "grammy";

import { translate, translateStyle } from "./translation/service.js";
import type {
  TranslationRequest,
  TranslationStyle,
} from "./translation/types.js";
import {
  createTranslationSession,
  getTranslationSession,
} from "./translation/translation-session.js";
import { getTranslationErrorMessage } from "./translation/error-messages.js";

import {
  getSupportedTargetLanguages,
  isSupportedTargetLanguage,
} from "./providers/deepl-languages.provider.js";

import {
  buildCommonLanguageKeyboard,
  buildLanguagePageKeyboard,
  buildLanguageConfirmationKeyboard,
} from "./translation/language-keyboard.js";

import { transliterate } from "./transliteration/service.js";

const token = process.env.BOT_TOKEN;

if (!token) {
  throw new Error("BOT_TOKEN is missing from environment variables.");
}

const bot = new Bot(token);

// Temporary in-memory storage for user language preferences.
const preferredLanguages = new Map<number, string>();

const STYLE_LABELS: Record<TranslationStyle, string> = {
  literal: "📖 Literal",
  natural: "💬 Natural",
  contextual: "🎯 Contextual",
};

function isAlternativeStyle(
  value: string | undefined,
): value is "literal" | "contextual" {
  return value === "literal" || value === "contextual";
}

async function getLanguages() {
  const languages = await getSupportedTargetLanguages();

  return [...languages].sort((a, b) => a.name.localeCompare(b.name));
}

async function showLanguageMenu(ctx: Context) {
  try {
    const languages = await getLanguages();

    await ctx.reply(
      "Welcome to Linguality! 🌍\n\n" +
        "I can translate your messages into different languages.\n\n" +
        "Choose your preferred target language below. " +
        "You can also use /translate to specify a language manually.",
      {
        reply_markup: buildCommonLanguageKeyboard(languages),
      },
    );
  } catch (error) {
    console.error("Unable to load language menu:", error);

    await ctx.reply(
      "Welcome to Linguality! 🌍\n\n" +
        "I couldn't load the language list right now. " +
        "You can still translate using /translate ES Hello.",
    );
  }
}

async function sendNaturalTranslation(
  ctx: Context,
  request: TranslationRequest,
) {
  const result = await translate(request);

  const pronunciation = await getPronunciationGuide(
    request,
    result.translatedText,
    result.detectedSourceLanguage,
  );

  const pronunciationText = pronunciation
    ? `\n\n🔤 ${pronunciation.label}: ${pronunciation.text}`
    : "";

  const userId = ctx.from?.id;

  if (userId === undefined) {
    await ctx.reply("Unable to identify the user.");
    return;
  }

  const sessionId = createTranslationSession(request, userId);
  const keyboard = new InlineKeyboard().text(
    "📖 Literal",
    `alternative:literal:${sessionId}`,
  );

  if (request.context?.trim()) {
    keyboard.text("🎯 Contextual", `alternative:contextual:${sessionId}`);
  }

  await ctx.reply(
    `💬 Natural translation · ${request.targetLanguage.toUpperCase()}\n\n` +
      result.translatedText +
      pronunciationText +
      "\n\nWant another version?",
    {
      reply_markup: keyboard,
    },
  );
}

interface PronunciationGuide {
  label: string;
  text: string;
}

async function getPronunciationGuide(
  request: TranslationRequest,
  translatedText: string,
  detectedSourceLanguage?: string,
): Promise<PronunciationGuide | undefined> {
  const targetLanguage = request.targetLanguage.toUpperCase();
  const sourceLanguage =
    detectedSourceLanguage?.toUpperCase() ??
    request.sourceLanguage?.toUpperCase();

  let language: "JA" | "ZH" | "KO";
  let textToTransliterate: string;

  if (
    targetLanguage === "JA" ||
    targetLanguage === "ZH" ||
    targetLanguage === "KO"
  ) {
    language = targetLanguage;
    textToTransliterate = translatedText;
  } else if (sourceLanguage?.startsWith("JA")) {
    language = "JA";
    textToTransliterate = request.text;
  } else if (sourceLanguage?.startsWith("ZH")) {
    language = "ZH";
    textToTransliterate = request.text;
  } else if (sourceLanguage?.startsWith("KO")) {
    language = "KO";
    textToTransliterate = request.text;
  } else {
    return undefined;
  }

  try {
    const result = await transliterate({
      text: textToTransliterate,
      language,
    });

    return {
      label: result.system,
      text: result.transliteratedText,
    };
  } catch (error) {
    console.warn(`${language} transliteration failed:`, error);
    return undefined;
  }
}

bot.command("start", async (ctx) => {
  await showLanguageMenu(ctx);
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "🌍 Linguality Help\n\n" +
      "Translate using your preferred language:\n" +
      "Simply send a message after selecting a language.\n\n" +
      "Or specify a language manually:\n" +
      "/translate <language> <text>\n\n" +
      "Examples:\n" +
      "/translate ES Hello, how are you?\n" +
      "/translate JA Good morning!\n\n" +
      "You can also provide context:\n" +
      "/translate ES It's a wrap | context: the filming has finished\n\n" +
      "Natural translation is provided by default. You can request Literal " +
      "or Contextual alternatives using the buttons below a translation.\n\n" +
      "Use /start to change your preferred language.",
  );
});

bot.command("translate", async (ctx) => {
  const input = ctx.match.trim();

  if (!input) {
    await ctx.reply(
      "Please provide a language code and the text to translate.\n\n" +
        "Example:\n" +
        "/translate ES Hello, how are you?",
    );
    return;
  }

  const firstSpace = input.indexOf(" ");

  if (firstSpace === -1) {
    await ctx.reply(
      "Please include the text you want translated.\n\n" +
        "Example: /translate ES Hello",
    );
    return;
  }

  const targetLanguage = input.slice(0, firstSpace).trim();
  const translationInput = input.slice(firstSpace + 1).trim();

  const contextMarker = /\s*\|\s*context:\s*/i;
  const markerMatch = contextMarker.exec(translationInput);

  let text = translationInput;
  let context: string | undefined;

  if (markerMatch) {
    const markerIndex = markerMatch.index;

    text = translationInput.slice(0, markerIndex).trim();

    context = translationInput
      .slice(markerIndex + markerMatch[0].length)
      .trim();

    if (!context) {
      await ctx.reply("Please provide context after '| context:'.");
      return;
    }
  }

  if (!text) {
    await ctx.reply("Please provide some text to translate.");
    return;
  }

  try {
    await sendNaturalTranslation(ctx, {
      text,
      targetLanguage,
      context,
    });
  } catch (error) {
    console.error("Translation error:", error);
    await ctx.reply(getTranslationErrorMessage(error));
  }
});

bot.on("callback_query:data", async (ctx) => {
  const data = ctx.callbackQuery.data;
  const userId = ctx.from?.id;

  if (userId === undefined) {
    await ctx.answerCallbackQuery({
      text: "Unable to identify the user.",
      show_alert: true,
    });
    return;
  }

  try {
    if (data.startsWith("alternative:")) {
      const parts = data.split(":");
      const styleValue = parts[1];
      const sessionId = parts[2];

      if (
        parts.length !== 3 ||
        !isAlternativeStyle(styleValue) ||
        !sessionId
      ) {
        await ctx.answerCallbackQuery({
          text: "Invalid translation request.",
          show_alert: true,
        });
        return;
      }

      const style = styleValue;
      const request = getTranslationSession(sessionId, userId);

      if (!request) {
        await ctx.answerCallbackQuery({
          text: "This translation session has expired or is unavailable.",
          show_alert: true,
        });
        return;
      }

      if (style === "contextual" && !request.context?.trim()) {
        await ctx.answerCallbackQuery({
          text: "Context is required for this translation style.",
          show_alert: true,
        });
        return;
      }

      await ctx.answerCallbackQuery({
        text: `Generating ${style} translation...`,
      });

      try {
        const result = await translateStyle(request, style);
        const pronunciation = await getPronunciationGuide(
          request,
          result.translatedText,
          result.detectedSourceLanguage,
        );

        const pronunciationText = pronunciation
          ? `\n\n🔤 ${pronunciation.label}: ${pronunciation.text}`
          : "";

        await ctx.reply(
          `${STYLE_LABELS[result.style]} translation · ` +
            `${request.targetLanguage.toUpperCase()}\n\n` +
            result.translatedText +
            pronunciationText,
        );
      } catch (error) {
        console.error("Alternative translation error:", error);
        await ctx.reply(getTranslationErrorMessage(error));
      }

      return;
    }

    if (data.startsWith("language:")) {
      const languageCode = data.slice("language:".length);

      const supported = await isSupportedTargetLanguage(languageCode);

      if (!supported) {
        await ctx.answerCallbackQuery({
          text: "This language is no longer available.",
          show_alert: true,
        });
        return;
      }

      preferredLanguages.set(userId, languageCode);

      const languages = await getLanguages();
      const selectedLanguage = languages.find(
        (language) =>
          language.lang.toUpperCase() === languageCode.toUpperCase(),
      );

      await ctx.answerCallbackQuery({
        text: "Language preference saved!",
      });

      await ctx.editMessageText(
        `Your preferred language is now ${selectedLanguage?.name ?? languageCode}.\n\n` +
          "You can send me text directly to translate it.",
        {
          reply_markup: buildLanguageConfirmationKeyboard(),
        },
      );

      return;
    }

    if (data.startsWith("languages:")) {
      const page = Number(data.slice("languages:".length));

      if (!Number.isInteger(page) || page < 0) {
        await ctx.answerCallbackQuery();
        return;
      }

      const languages = await getLanguages();

      await ctx.answerCallbackQuery();

      await ctx.editMessageText("🌍 Choose a target language:", {
        reply_markup: buildLanguagePageKeyboard(languages, page),
      });

      return;
    }

    if (data === "language_menu") {
      const languages = await getLanguages();

      await ctx.answerCallbackQuery();

      await ctx.editMessageText("🌍 Choose your preferred target language:", {
        reply_markup: buildCommonLanguageKeyboard(languages),
      });

      return;
    }

    if (data === "show_help") {
      await ctx.answerCallbackQuery();

      await ctx.editMessageText(
        "🌍 Linguality Help\n\n" +
          "Select a language to set your preference, then send text directly.\n\n" +
          "You can also use:\n" +
          "/translate ES Hello\n\n" +
          "Add context with:\n" +
          "/translate ES It's a wrap | context: the filming has finished",
      );

      return;
    }

    if (data === "close_menu") {
      await ctx.answerCallbackQuery({
        text: "You're all set!",
      });

      await ctx.editMessageReplyMarkup({
        reply_markup: { inline_keyboard: [] },
      });

      return;
    }

    await ctx.answerCallbackQuery();
  } catch (error) {
    console.error("Callback query error:", error);

    await ctx.answerCallbackQuery({
      text: "Something went wrong. Please try again.",
      show_alert: true,
    });
  }
});

bot.on("message:text", async (ctx) => {
  const userId = ctx.from?.id;

  if (userId === undefined) {
    return;
  }

  const targetLanguage = preferredLanguages.get(userId);
  const text = ctx.message.text.trim();

  if (!targetLanguage) {
    await ctx.reply(
      "Choose your preferred language first using /start.\n\n" +
        "Alternatively, use /translate ES Hello.",
    );
    return;
  }

  if (!text) {
    return;
  }

  try {
    await ctx.reply("Translating... 🌍");

    await sendNaturalTranslation(ctx, {
      text,
      targetLanguage,
    });
  } catch (error) {
    console.error("Translation error:", error);
    await ctx.reply(getTranslationErrorMessage(error));
  }
});

bot.catch((err) => {
  console.error("Bot encountered an error:", err);
});

bot.start();

console.log("Linguality is running!");
