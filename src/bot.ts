import "dotenv/config";
import { Bot } from "grammy";
import { translateText } from "./providers/translation/myMemory.provider.js";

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
  const text = input.slice(firstSpace + 1).trim();

  if (!text) {
    await ctx.reply("Please provide some text to translate.");
    return;
  }

  try {
    await ctx.reply("Translating...");

    const result = await translateText({
      text,
      targetLanguage,
    });

    await ctx.reply(
      `🌍 Natural translation (${targetLanguage}):\n\n${result.translatedText}`,
    );
  } catch (error) {
    console.error("Translation error:", error);

    await ctx.reply(
      "Sorry, I couldn't translate that message. Please try again.",
    );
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
