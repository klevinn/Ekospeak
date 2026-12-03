import "dotenv/config";
import { Bot } from "grammy";
import { translateAllStyles } from "./translation/service.js";
import { getTranslationErrorMessage } from "./translation/error-messages.js";

const token = process.env.BOT_TOKEN;

if (!token) {
  throw new Error("BOT_TOKEN is missing from environment variables.");
}

const bot = new Bot(token);

bot.command("start", async (ctx) => {
  await ctx.reply(
    "Hi, I'm LinguaBot 🌍\n\n" +
      "I can translate text into different languages and show a few styles.\n\n" +
      "Send /help to see how to get started.",
  );
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "Translate text into another language with:\n\n" +
      "/translate <language> <text>\n\n" +
      "Examples:\n" +
      "/translate ES Hello, how are you?\n" +
      "/translate JA Good morning!\n\n" +
      "You'll get literal and natural styles. Add context for a contextual version like this:\n\n" +
      "/translate ES It's a wrap | context: the filming has finished",
  );
});

bot.command("translate", async (ctx) => {
  const input = ctx.match.trim();

  if (!input) {
    await ctx.reply(
      "Send a language code and the text to translate.\n\n" +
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
      await ctx.reply("Please provide some context after '| context:'.");
      return;
    }
  }
  if (!text) {
    await ctx.reply("Please provide some text to translate.");
    return;
  }

  try {
    await ctx.reply("Translating your message... 🌍");

    const result = await translateAllStyles({
      text,
      targetLanguage,
      ...(context ? { context } : {}),
    });

    const styleLabels = {
      literal: "📖 Literal",
      natural: "💬 Natural",
      contextual: "🎯 Contextual",
    };

    const translationSections = result.translations.map(
      (translation) =>
        `${styleLabels[translation.style]}:\n${translation.translatedText}`,
    );

    const failureSections = result.failures.map(
      (failure) => `${styleLabels[failure.style]}: Unavailable this time.`,
    );

    if (translationSections.length === 0) {
      await ctx.reply(
        "I couldn't get a translation this time. Please try again.",
      );
      return;
    }

    const response = [
      `🌍 Translations to ${targetLanguage.toUpperCase()}`,
      "",
      ...translationSections,
      ...(failureSections.length > 0
        ? [
            "",
            "⚠️ A few styles weren't available this time:",
            ...failureSections,
          ]
        : []),
    ].join("\n\n");

    await ctx.reply(response);
  } catch (error) {
    console.error("Translation error:", error);

    await ctx.reply(getTranslationErrorMessage(error));
  }
});

bot.on("message:text", async (ctx) => {
  await ctx.reply(
    "To translate a message, send:\n\n" +
      "/translate <language> <text>\n\n" +
      "Example: /translate ES Hello",
  );
});

bot.catch((err) => {
  console.error("Bot encountered an error:", err);
});

bot.start();
console.log("LinguaBot is running!");
