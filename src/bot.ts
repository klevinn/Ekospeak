import "dotenv/config";

import { Bot, type Context } from "grammy";

import { translate } from "./translation/service.js";
import { translateAllStyles } from "./translation/service.js";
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

const token = process.env.BOT_TOKEN;

if (!token) {
  throw new Error("BOT_TOKEN is missing from environment variables.");
}

const bot = new Bot(token);

// Temporary in-memory storage for user language preferences.
const preferredLanguages = new Map<number, string>();

async function getLanguages() {
  const languages = await getSupportedTargetLanguages();

  return [...languages].sort((a, b) => a.name.localeCompare(b.name));
}

async function showLanguageMenu(ctx: Context) {
  try {
    const languages = await getLanguages();

    await ctx.reply(
      "Welcome to LinguaBot! 🌍\n\n" +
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
      "Welcome to LinguaBot! 🌍\n\n" +
        "I couldn't load the language list right now. " +
        "You can still translate using /translate ES Hello.",
    );
  }
}

bot.command("start", async (ctx) => {
  await showLanguageMenu(ctx);
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "🌍 LinguaBot Help\n\n" +
      "Translate using your preferred language:\n" +
      "Simply send a message after selecting a language.\n\n" +
      "Or specify a language manually:\n" +
      "/translate <language> <text>\n\n" +
      "Examples:\n" +
      "/translate ES Hello, how are you?\n" +
      "/translate JA Good morning!\n\n" +
      "You can also provide context:\n" +
      "/translate ES It's a wrap | context: the filming has finished\n\n" +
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
    await ctx.reply("Translating your message... 🌍");

    if (context) {
      const result = await translateAllStyles({
        text,
        targetLanguage,
        context,
      });

      const styleLabels = {
        literal: "📖 Literal",
        natural: "💬 Natural",
        contextual: "🎯 Contextual",
      };

      const sections = result.translations.map(
        (translation) =>
          `${styleLabels[translation.style]}:\n${translation.translatedText}`,
      );

      if (sections.length === 0) {
        await ctx.reply(
          "I couldn't translate your message this time. Please try again.",
        );
        return;
      }

      await ctx.reply(
        `🌍 Translations to ${targetLanguage.toUpperCase()}\n\n` +
          sections.join("\n\n"),
      );

      return;
    }

    const result = await translate({
      text,
      targetLanguage,
    });

    await ctx.reply(
      `💬 Natural translation · ${targetLanguage.toUpperCase()}\n\n` +
        result.translatedText,
    );
  } catch (error) {
    console.error("Translation error:", error);
    await ctx.reply(getTranslationErrorMessage(error));
  }
});

// Handle language selection and navigation buttons.
bot.on("callback_query:data", async (ctx) => {
  const data = ctx.callbackQuery.data;
  const userId = ctx.from.id;

  try {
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
        "🌍 LinguaBot Help\n\n" +
          "Select a language to set your preference, then send text directly.\n\n" +
          "You can also use:\n" +
          "/translate ES Hello\n\n" +
          "Add context with:\n" +
          "/translate ES It's a wrap | context: the filming has finished",
      );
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

    if (data === "language_menu") {
      const languages = await getLanguages();

      await ctx.answerCallbackQuery();

      await ctx.editMessageText("🌍 Choose your preferred target language:", {
        reply_markup: buildCommonLanguageKeyboard(languages),
      });

      return;
    }
  } catch (error) {
    console.error("Language selection error:", error);

    await ctx.answerCallbackQuery({
      text: "Something went wrong. Please try again.",
      show_alert: true,
    });
  }
});

// Translate ordinary text using the user's preferred language.
bot.on("message:text", async (ctx) => {
  const targetLanguage = preferredLanguages.get(ctx.from.id);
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

    const result = await translate({
      text,
      targetLanguage,
    });

    await ctx.reply(
      `💬 Natural translation · ${targetLanguage.toUpperCase()}\n\n` +
        result.translatedText,
    );
  } catch (error) {
    console.error("Translation error:", error);
    await ctx.reply(getTranslationErrorMessage(error));
  }
});

bot.catch((err) => {
  console.error("Bot encountered an error:", err);
});

bot.start();

console.log("LinguaBot is running!");
