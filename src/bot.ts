import "dotenv/config";
import { Bot } from "grammy";
import { translateAllStyles } from "./providers/translation/translation.service.js";
import { getTranslationErrorMessage } from "./providers/translation/translation.error-messages.js";

// Retrieve Telegram bot token
const token = process.env.BOT_TOKEN;

if (!token) {
  throw new Error("BOT_TOKEN is missing from environment variables.");
}

// Initialise bot
const bot = new Bot(token);

// Start command
bot.command("start", async (ctx) => {
  await ctx.reply(
    "Welcome to LinguaBot! 🌍\n\n" +
      "I'm your multilingual translation assistant.\n\n" +
      "Use /translate to translate your first message!",
  );
});

// Help command
bot.command("help", async (ctx) => {
  await ctx.reply(
    "Here's what I can do:\n\n" +
      "/translate <language> <text>\n\n" +
      "Examples:\n" +
      "/translate es Hello, how are you?\n" +
      "/translate ja Good morning!\n" +
      "/translate fr Thank you!\n\n" +
      "Translation styles:\n" +
      "• Literal\n" +
      "• Natural\n" +
      "• Contextual\n\n" +
      "More features coming soon!",
  );
});

// Translation command
bot.command("translate", async (ctx) => {
  const input = ctx.match.trim();

  if (!input) {
    await ctx.reply(
      "Please provide a target language and text.\n\n" +
        "Example:\n" +
        "/translate es Hello, how are you?",
    );
    return;
  }

  // Extract target language and source text
  const firstSpace = input.indexOf(" ");

  if (firstSpace === -1) {
    await ctx.reply(
      "Please include the text you want translated.\n\n" +
        "Example: /translate es Hello",
    );
    return;
  }

  const targetLanguage = input.slice(0, firstSpace).trim();
  const translationInput = input.slice(firstSpace + 1).trim();

  // Extract optional context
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

    // Format successful translations
    const styleLabels = {
      literal: "📖 Literal",
      natural: "💬 Natural",
      contextual: "🎯 Contextual",
    };

    const translationSections = result.translations.map(
      (translation) =>
        `${styleLabels[translation.style]}:\n${translation.translatedText}`,
    );

    // Format failed translations
    const failureSections = result.failures.map(
      (failure) =>
        `${styleLabels[failure.style]}: Unavailable for this request.`,
    );

    // Handle the case where every translation failed
    if (translationSections.length === 0) {
      await ctx.reply(
        "Sorry, I couldn't generate any translations. Please try again.",
      );
      return;
    }

    const response = [
      `🌍 Translations (${targetLanguage.toUpperCase()})`,
      "",
      ...translationSections,
      ...(failureSections.length > 0
        ? [
            "",
            "⚠️ Some translations could not be generated:",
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

// Handle ordinary text messages
bot.on("message:text", async (ctx) => {
  await ctx.reply(
    "To translate a message, use:\n\n" +
      "/translate <language> <text>\n\n" +
      "Example: /translate es Hello",
  );
});

// Error handling
bot.catch((err) => {
  console.error("Bot encountered an error:", err);
});

// Start bot
bot.start();
console.log("LinguaBot is running!");
