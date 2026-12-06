import "dotenv/config";

import { Bot, InlineKeyboard, type Context } from "grammy";

import { translate, refineTranslation } from "./translation/service.js";

import type {
  TranslationRequest,
  TranslationResult,
  TranslationTone,
} from "./translation/types.js";

import {
  createTranslationSession,
  getTranslationSession,
} from "./translation/translation-session.js";

import { getTranslationErrorMessage } from "./translation/error-messages.js";

import {
  getSupportedTargetLanguages,
  isSupportedTargetLanguage,
  isSupportedSourceLanguage,
} from "./providers/deepl-languages.provider.js";

import { supportsCustomInstructions } from "./providers/deepl.provider.js";

import {
  buildCommonLanguageKeyboard,
  buildLanguagePageKeyboard,
  buildLanguageConfirmationKeyboard,
} from "./translation/language-keyboard.js";

import { transliterate } from "./transliteration/service.js";

import { getWordBreakdown } from "./translation/word-breakdown.service.js";

import { acquireRateLimit } from "./translation/rate-limiter.js";

const token = process.env.BOT_TOKEN;

if (!token) {
  throw new Error("BOT_TOKEN is missing from environment variables.");
}

const bot = new Bot(token);

const preferredLanguages = new Map<number, string>();
const pronunciationPreferences = new Map<number, boolean>();

interface PendingCustomRefinement {
  sessionId: string;
  chatId: number;
  promptMessageId: number;
  expiresAt: number;
}

const pendingCustomRefinements = new Map<number, PendingCustomRefinement>();

const CUSTOM_REFINEMENT_DURATION_MS = 5 * 60 * 1000;
const MAX_CUSTOM_INSTRUCTION_LENGTH = 300;
const MAX_PENDING_CUSTOM_REFINEMENTS = 1000;
const LANGUAGES_PER_PAGE = 8;

// Session IDs are generated using crypto.randomUUID().
const SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LANGUAGE_CODE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;

const TONE_VALUES = ["formal", "casual", "friendly", "professional"] as const;

function isValidSessionId(value: string | undefined): value is string {
  return value !== undefined && SESSION_ID_PATTERN.test(value);
}

function isValidLanguageCode(value: string): boolean {
  return LANGUAGE_CODE_PATTERN.test(value);
}

function isTranslationTone(
  value: string | undefined,
): value is TranslationTone {
  return (
    value === "formal" ||
    value === "casual" ||
    value === "friendly" ||
    value === "professional"
  );
}

function isPronunciationEnabled(userId: number): boolean {
  return pronunciationPreferences.get(userId) ?? true;
}

function removeExpiredPendingCustomRefinements(exceptUserId?: number): void {
  const now = Date.now();

  for (const [userId, pending] of pendingCustomRefinements) {
    if (userId === exceptUserId) {
      continue;
    }

    if (now >= pending.expiresAt) {
      pendingCustomRefinements.delete(userId);
    }
  }
}

function storePendingCustomRefinement(
  userId: number,
  pending: PendingCustomRefinement,
): void {
  removeExpiredPendingCustomRefinements(userId);

  pendingCustomRefinements.delete(userId);

  if (pendingCustomRefinements.size >= MAX_PENDING_CUSTOM_REFINEMENTS) {
    const oldestUserId = pendingCustomRefinements.keys().next().value;

    if (oldestUserId !== undefined) {
      pendingCustomRefinements.delete(oldestUserId);
    }
  }

  pendingCustomRefinements.set(userId, pending);
}

function buildSettingsKeyboard(enabled: boolean): InlineKeyboard {
  return new InlineKeyboard().text(
    enabled ? "🔕 Turn off pronunciation" : "🔔 Turn on pronunciation",
    enabled ? "settings:pronunciation:off" : "settings:pronunciation:on",
  );
}

function buildSettingsMessage(enabled: boolean): string {
  return (
    "⚙️ Ekospeak Settings\n\n" +
    `Pronunciation guides: ${enabled ? "ON 🔔" : "OFF 🔕"}\n\n` +
    "Control whether pronunciation guides appear " +
    "alongside supported translations."
  );
}

const TONE_LABELS: Record<TranslationTone, string> = {
  formal: "Formal",
  casual: "Casual",
  friendly: "Friendly",
  professional: "Professional",
};

function buildRefinementKeyboard(sessionId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("Formal", `refine:tone:formal:${sessionId}`)
    .text("Casual", `refine:tone:casual:${sessionId}`)
    .row()
    .text("Friendly", `refine:tone:friendly:${sessionId}`)
    .text("Professional", `refine:tone:professional:${sessionId}`)
    .row()
    .text("✏️ Custom instructions", `refine:custom:${sessionId}`);
}

function formatLanguageName(languageCode?: string): string | undefined {
  if (!languageCode?.trim()) {
    return undefined;
  }

  try {
    const displayNames = new Intl.DisplayNames(["en"], {
      type: "language",
    });

    return (
      displayNames.of(languageCode.trim().toLowerCase()) ??
      languageCode.toUpperCase()
    );
  } catch {
    return languageCode.toUpperCase();
  }
}

function buildTranslationLanguageLabel(
  result: TranslationResult,
  request: TranslationRequest,
): string {
  const sourceLanguage = formatLanguageName(result.detectedSourceLanguage);

  const targetLanguage =
    formatLanguageName(request.targetLanguage) ??
    request.targetLanguage.toUpperCase();

  if (sourceLanguage) {
    return `${sourceLanguage} → ${targetLanguage}`;
  }

  return targetLanguage;
}

async function getLanguages() {
  const languages = await getSupportedTargetLanguages();

  return [...languages].sort((a, b) => a.name.localeCompare(b.name));
}

async function parseManualLanguages(
  firstToken: string,
  remainingInput: string,
): Promise<{
  sourceLanguage?: string;
  targetLanguage: string;
  translationInput: string;
}> {
  const secondSpace = remainingInput.indexOf(" ");

  if (secondSpace === -1) {
    return {
      targetLanguage: firstToken.toUpperCase(),
      translationInput: remainingInput,
    };
  }

  const secondToken = remainingInput.slice(0, secondSpace).trim();
  const possibleText = remainingInput.slice(secondSpace + 1).trim();

  if (!possibleText) {
    return {
      targetLanguage: firstToken.toUpperCase(),
      translationInput: remainingInput,
    };
  }

  const [sourceIsSupported, targetIsSupported] = await Promise.all([
    isSupportedSourceLanguage(firstToken),
    isSupportedTargetLanguage(secondToken),
  ]);

  if (
    /^[A-Za-z]{2,3}$/.test(firstToken) &&
    /^[A-Za-z]{2,3}$/.test(secondToken) &&
    sourceIsSupported &&
    targetIsSupported
  ) {
    return {
      sourceLanguage: firstToken.toUpperCase(),
      targetLanguage: secondToken.toUpperCase(),
      translationInput: possibleText,
    };
  }

  return {
    targetLanguage: firstToken.toUpperCase(),
    translationInput: remainingInput,
  };
}

async function showLanguageMenu(ctx: Context) {
  try {
    const languages = await getLanguages();

    await ctx.reply(
      "Welcome to Ekospeak! 🌍\n\n" +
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
      "Welcome to Ekospeak! 🌍\n\n" +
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

  const userId = ctx.from?.id;

  if (userId === undefined) {
    await ctx.reply("Unable to identify the user.");
    return;
  }

  const pronunciation = await getPronunciationGuide(
    request,
    result.translatedText,
    userId,
  );

  const pronunciationText = pronunciation
    ? `\n\n🔤 ${pronunciation.label}: ${pronunciation.text}`
    : "";

  const fallbackNotice =
    result.provider === "mymemory"
      ? request.context?.trim()
        ? "\n\n⚠️ DeepL was unavailable, so this translation was provided by MyMemory. Your supplied context was not applied, so the result may be less accurate."
        : "\n\n⚠️ DeepL was unavailable, so this translation was provided by MyMemory. The result may differ in quality."
      : "";

  const sessionId = createTranslationSession(request, userId);

  const keyboard = new InlineKeyboard().text(
    "🔎 Word Breakdown",
    `wordbreakdown:${sessionId}`,
  );

  if (supportsCustomInstructions(request.targetLanguage)) {
    keyboard.row().text("✨ Refine translation", `refine:menu:${sessionId}`);
  }

  const languageLabel = buildTranslationLanguageLabel(result, request);

  await ctx.reply(
    `💬 Natural translation · ${languageLabel}\n\n` +
      result.translatedText +
      pronunciationText +
      fallbackNotice +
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
  userId: number,
): Promise<PronunciationGuide | undefined> {
  if (!isPronunciationEnabled(userId)) {
    return undefined;
  }

  const targetLanguage = request.targetLanguage.toUpperCase();

  if (
    targetLanguage !== "JA" &&
    targetLanguage !== "ZH" &&
    targetLanguage !== "KO"
  ) {
    return undefined;
  }

  try {
    const result = await transliterate({
      text: translatedText,
      language: targetLanguage,
    });

    return {
      label: result.system,
      text: result.transliteratedText,
    };
  } catch (error) {
    console.warn(`${targetLanguage} transliteration failed:`, error);
    return undefined;
  }
}

// -----------------------------------------------------------------------------
// Rate-limiting middleware
// -----------------------------------------------------------------------------

bot.use(async (ctx, next) => {
  const userId = ctx.from?.id;

  if (userId === undefined) {
    await next();
    return;
  }

  const messageText = ctx.message?.text;
  const callbackData = ctx.callbackQuery?.data;

  const isManualTranslation = messageText?.startsWith("/translate") ?? false;

  removeExpiredPendingCustomRefinements(userId);

  const pending = pendingCustomRefinements.get(userId);

  const isCustomRefinementReply = Boolean(
    pending &&
    Date.now() < pending.expiresAt &&
    messageText &&
    ctx.chat?.id === pending.chatId &&
    ctx.message?.reply_to_message?.message_id === pending.promptMessageId,
  );

  const isPreferredLanguageTranslation = Boolean(
    messageText &&
    !messageText.startsWith("/") &&
    preferredLanguages.has(userId) &&
    !isCustomRefinementReply,
  );

  const isWordBreakdown =
    callbackData !== undefined &&
    /^wordbreakdown:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      callbackData,
    );

  const isToneRefinement =
    callbackData !== undefined &&
    /^refine:tone:(formal|casual|friendly|professional):[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      callbackData,
    );

  const isRateLimitedOperation =
    isManualTranslation ||
    isPreferredLanguageTranslation ||
    isCustomRefinementReply ||
    isWordBreakdown ||
    isToneRefinement;

  if (!isRateLimitedOperation) {
    await next();
    return;
  }

  const { result, release } = acquireRateLimit(userId);

  if (!result.allowed) {
    const wait = result.retryAfterSeconds ?? 1;

    const message =
      result.reason === "concurrent"
        ? "⏳ You already have a request in progress. Please wait for it to finish."
        : `⏳ You've reached the request limit. Please try again in ${wait} seconds.`;

    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery({
        text: message,
        show_alert: true,
      });
    } else {
      await ctx.reply(message);
    }

    return;
  }

  try {
    await next();
  } finally {
    release();
  }
});

// -----------------------------------------------------------------------------
// Commands
// -----------------------------------------------------------------------------

bot.command("start", async (ctx) => {
  await showLanguageMenu(ctx);
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "🌍 Ekospeak Help\n\n" +
      "Translate using your preferred language:\n" +
      "Simply send a message after selecting a language.\n\n" +
      "Or specify a target language manually:\n" +
      "/translate <target> <text>\n\n" +
      "You can also specify both source and target languages:\n" +
      "/translate <source> <target> <text>\n\n" +
      "Examples:\n" +
      "/translate ES Hello, how are you?\n" +
      "/translate FR ES Bonjour, comment allez-vous?\n\n" +
      "To include context, append | context: after your text:\n" +
      "Note: If DeepL is unavailable, a fallback provider may be used. " +
      "Your context may not be applied by the fallback provider.\n\n" +
      "/translate ES It's a wrap | context: the filming has finished\n\n" +
      "Natural translation is provided by default. You can request a " +
      "Word Breakdown to see individual word translations.\n\n" +
      "Use /settings to manage your pronunciation preferences.\n\n" +
      "Use /start to change your preferred language.",
  );
});

bot.command("settings", async (ctx) => {
  const userId = ctx.from?.id;

  if (userId === undefined) {
    await ctx.reply("Unable to identify the user.");
    return;
  }

  const enabled = isPronunciationEnabled(userId);

  await ctx.reply(buildSettingsMessage(enabled), {
    reply_markup: buildSettingsKeyboard(enabled),
  });
});

bot.command("translate", async (ctx) => {
  const input = ctx.match.trim();

  if (!input) {
    await ctx.reply(
      "Please provide a target language and the text to translate.\n\n" +
        "Examples:\n" +
        "/translate ES Hello\n" +
        "/translate FR ES Bonjour",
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

  const firstToken = input.slice(0, firstSpace).trim();
  const remainingInput = input.slice(firstSpace + 1).trim();

  const parsedLanguages = await parseManualLanguages(
    firstToken,
    remainingInput,
  );

  const { sourceLanguage } = parsedLanguages;
  const targetLanguage = parsedLanguages.targetLanguage;
  const translationInput = parsedLanguages.translationInput;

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
      sourceLanguage,
      context,
    });
  } catch (error) {
    console.error("Translation error:", error);
    await ctx.reply(getTranslationErrorMessage(error));
  }
});

// -----------------------------------------------------------------------------
// Callback query handling
// -----------------------------------------------------------------------------

bot.on("callback_query:data", async (ctx) => {
  const data = ctx.callbackQuery.data;
  const userId = ctx.from?.id;

  let callbackAnswered = false;

  // Centralise callback acknowledgement so each callback is answered at most
  // once. This also prevents the catch block from answering an already-answered
  // callback query.
  const answerCallback = async (
    text?: string,
    showAlert = false,
  ): Promise<void> => {
    if (callbackAnswered) {
      return;
    }

    callbackAnswered = true;

    if (text) {
      await ctx.answerCallbackQuery({
        text,
        show_alert: showAlert,
      });
    } else {
      await ctx.answerCallbackQuery();
    }
  };

  try {
    if (userId === undefined) {
      await answerCallback("Unable to identify the user.", true);
      return;
    }

    // Settings callback: exact format required.
    const settingsMatch = /^settings:pronunciation:(on|off)$/.exec(data);

    if (settingsMatch) {
      const enabled = settingsMatch[1] === "on";

      pronunciationPreferences.set(userId, enabled);

      await answerCallback(
        `Pronunciation guides ${enabled ? "enabled" : "disabled"}.`,
      );

      await ctx.editMessageText(buildSettingsMessage(enabled), {
        reply_markup: buildSettingsKeyboard(enabled),
      });

      return;
    }

    // Word Breakdown callback: requires a valid UUID.
    const wordBreakdownMatch =
      /^wordbreakdown:([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
        data,
      );

    if (wordBreakdownMatch) {
      const sessionId = wordBreakdownMatch[1];

      const request = getTranslationSession(sessionId, userId);

      if (!request) {
        await answerCallback(
          "This translation session has expired or is unavailable.",
          true,
        );
        return;
      }

      await answerCallback("Breaking down each word...");

      try {
        const result = await getWordBreakdown({
          text: request.text,
          targetLanguage: request.targetLanguage,
          sourceLanguage: request.sourceLanguage,
        });

        const sourceLanguage =
          formatLanguageName(
            result.detectedSourceLanguage ?? request.sourceLanguage,
          ) ?? "Source";

        const targetLanguage =
          formatLanguageName(request.targetLanguage) ??
          request.targetLanguage.toUpperCase();

        const lines = result.words.map(
          (word, index) =>
            `${index + 1}. ${word.originalWord} → ${word.translatedWord}`,
        );

        const heading = `🔎 Word Breakdown · ${sourceLanguage} → ${targetLanguage}\n\n`;

        const footer =
          "\nEach word is translated independently. " +
          "Translations may not form a natural sentence when combined.";

        const maxMessageLength = 3500;
        let message = heading;

        for (const line of lines) {
          if (
            message.length + line.length + footer.length + 1 >
            maxMessageLength
          ) {
            await ctx.reply(message);
            message = "";
          }

          message += `${line}\n`;
        }

        await ctx.reply(message + footer);
      } catch (error) {
        console.error("Word breakdown error:", error);
        await ctx.reply(getTranslationErrorMessage(error));
      }

      return;
    }

    // Refinement callbacks: each action has a strict format.
    const refinementMatch =
      /^refine:(menu|custom):([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
        data,
      );

    const toneRefinementMatch =
      /^refine:tone:(formal|casual|friendly|professional):([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
        data,
      );

    if (refinementMatch || toneRefinementMatch) {
      const action = refinementMatch?.[1] ?? "tone";
      const sessionId = refinementMatch?.[2] ?? toneRefinementMatch?.[2];

      if (!isValidSessionId(sessionId)) {
        await answerCallback("Invalid refinement request.", true);
        return;
      }

      const request = getTranslationSession(sessionId, userId);

      if (!request) {
        await answerCallback(
          "This translation session has expired or is unavailable.",
          true,
        );
        return;
      }

      if (action === "menu") {
        await answerCallback();

        await ctx.editMessageReplyMarkup({
          reply_markup: buildRefinementKeyboard(sessionId),
        });

        return;
      }

      if (action === "custom") {
        const chatId = ctx.chat?.id;

        if (chatId === undefined) {
          await answerCallback("Unable to identify this chat.", true);
          return;
        }

        await answerCallback();

        const prompt = await ctx.reply(
          "✏️ **Custom refinement**\n\n" +
            "Reply to this message with how you'd like me to refine the translation.\n\n" +
            "For example: Make it sound more natural and less formal.\n\n" +
            `Maximum length: ${MAX_CUSTOM_INSTRUCTION_LENGTH} characters.`,
          {
            parse_mode: "Markdown",
            reply_markup: { force_reply: true },
          },
        );

        storePendingCustomRefinement(userId, {
          sessionId,
          chatId,
          promptMessageId: prompt.message_id,
          expiresAt: Date.now() + CUSTOM_REFINEMENT_DURATION_MS,
        });

        return;
      }

      const toneValue = toneRefinementMatch?.[1];

      if (!isTranslationTone(toneValue)) {
        await answerCallback("Invalid tone selection.", true);
        return;
      }

      const tone = toneValue;

      await answerCallback(`Generating ${tone} translation...`);

      try {
        const result = await refineTranslation(request, {
          type: "tone",
          tone,
        });

        const pronunciation = await getPronunciationGuide(
          request,
          result.translatedText,
          userId,
        );

        const pronunciationText = pronunciation
          ? `\n\n🔤 ${pronunciation.label}: ${pronunciation.text}`
          : "";

        const languageLabel = buildTranslationLanguageLabel(result, request);

        await ctx.reply(
          `✨ ${TONE_LABELS[tone]} tone · ${languageLabel}\n\n` +
            result.translatedText +
            pronunciationText,
        );
      } catch (error) {
        console.error("Tone refinement error:", error);
        await ctx.reply(getTranslationErrorMessage(error));
      }

      return;
    }

    // Language selection callback.
    const languageMatch =
      /^language:([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/.exec(data);

    if (languageMatch) {
      const languageCode = languageMatch[1];

      // Acknowledge before the provider lookup.
      await answerCallback();

      const supported = await isSupportedTargetLanguage(languageCode);

      if (!supported) {
        await ctx.reply(
          "This language is no longer available. Please open the language menu again.",
        );
        return;
      }

      const languages = await getLanguages();

      const selectedLanguage = languages.find(
        (language) =>
          language.lang.toUpperCase() === languageCode.toUpperCase(),
      );

      if (!selectedLanguage) {
        await ctx.reply(
          "This language is no longer available. Please open the language menu again.",
        );
        return;
      }

      preferredLanguages.set(userId, selectedLanguage.lang);

      await ctx.editMessageText(
        `Your preferred language is now ${selectedLanguage.name}.\n\n` +
          "You can send me text directly to translate it.",
        {
          reply_markup: buildLanguageConfirmationKeyboard(),
        },
      );

      return;
    }

    // Language pagination callback.
    const paginationMatch = /^languages:(0|[1-9]\d*)$/.exec(data);

    if (paginationMatch) {
      const page = Number(paginationMatch[1]);

      if (!Number.isSafeInteger(page)) {
        await answerCallback("Invalid language page.", true);
        return;
      }

      // Acknowledge before loading the language list.
      await answerCallback();

      const languages = await getLanguages();
      const totalPages = Math.ceil(languages.length / LANGUAGES_PER_PAGE);

      if (totalPages === 0 || page >= totalPages) {
        await ctx.editMessageText(
          "That language page is no longer available. Please reopen the language menu.",
          {
            reply_markup: buildCommonLanguageKeyboard(languages),
          },
        );
        return;
      }

      await ctx.editMessageText("🌍 Choose a target language:", {
        reply_markup: buildLanguagePageKeyboard(languages, page),
      });

      return;
    }

    // Static callbacks.
    if (data === "language_menu") {
      await answerCallback();

      const languages = await getLanguages();

      await ctx.editMessageText("🌍 Choose your preferred target language:", {
        reply_markup: buildCommonLanguageKeyboard(languages),
      });

      return;
    }

    if (data === "show_help") {
      await answerCallback();

      await ctx.editMessageText(
        "🌍 Ekospeak Help\n\n" +
          "Select a language to set your preference, then send text directly.\n\n" +
          "You can also use:\n" +
          "/translate ES Hello\n" +
          "/translate FR ES Bonjour\n\n" +
          "To include context, append | context: after your text:\n" +
          "/translate ES It's a wrap | context: the filming has finished\n\n" +
          "Natural translation is provided by default. Use Word Breakdown " +
          "to see individual word translations.\n\n" +
          "Use /settings to manage your pronunciation preferences.",
      );

      return;
    }

    if (data === "close_menu") {
      await answerCallback("You're all set!");

      await ctx.editMessageReplyMarkup({
        reply_markup: { inline_keyboard: [] },
      });

      return;
    }

    // Anything not matching an explicitly supported callback format is rejected.
    await answerCallback(
      "This button is invalid or no longer supported.",
      true,
    );
  } catch (error) {
    console.error("Callback query error:", error);

    if (!callbackAnswered) {
      try {
        await answerCallback("Something went wrong. Please try again.", true);
      } catch (answerError) {
        console.error("Unable to answer callback query:", answerError);
      }
    } else {
      try {
        await ctx.reply("Something went wrong. Please try again.");
      } catch (replyError) {
        console.error("Unable to send callback error message:", replyError);
      }
    }
  }
});

// -----------------------------------------------------------------------------
// Text message handling
// -----------------------------------------------------------------------------

bot.on("message:text", async (ctx) => {
  const userId = ctx.from?.id;

  if (userId === undefined) {
    return;
  }

  const pending = pendingCustomRefinements.get(userId);

  if (pending) {
    const isReplyToPendingPrompt =
      ctx.chat.id === pending.chatId &&
      ctx.message.reply_to_message?.message_id === pending.promptMessageId;

    if (Date.now() >= pending.expiresAt) {
      pendingCustomRefinements.delete(userId);

      if (isReplyToPendingPrompt) {
        await ctx.reply(
          "This custom refinement prompt has expired. Please open Refine translation again.",
        );
        return;
      }
    } else if (isReplyToPendingPrompt) {
      const instruction = ctx.message.text.trim();

      if (!instruction) {
        await ctx.reply("Please provide a custom instruction.");
        return;
      }

      if (instruction.length > MAX_CUSTOM_INSTRUCTION_LENGTH) {
        await ctx.reply(
          `Your instruction is too long. Please keep it within ${MAX_CUSTOM_INSTRUCTION_LENGTH} characters.`,
        );
        return;
      }

      const request = getTranslationSession(pending.sessionId, userId);

      if (!request) {
        pendingCustomRefinements.delete(userId);

        await ctx.reply(
          "The original translation session has expired. Please translate your text again.",
        );
        return;
      }

      // Consume the prompt before making the API request.
      pendingCustomRefinements.delete(userId);

      try {
        await ctx.reply("Refining your translation... ✨");

        const result = await refineTranslation(request, {
          type: "custom",
          instruction,
        });

        const pronunciation = await getPronunciationGuide(
          request,
          result.translatedText,
          userId,
        );

        const pronunciationText = pronunciation
          ? `\n\n🔤 ${pronunciation.label}: ${pronunciation.text}`
          : "";

        const languageLabel = buildTranslationLanguageLabel(result, request);

        await ctx.reply(
          `✨ Custom refinement · ${languageLabel}\n\n` +
            result.translatedText +
            pronunciationText,
        );
      } catch (error) {
        console.error("Custom refinement error:", error);
        await ctx.reply(getTranslationErrorMessage(error));
      }

      return;
    }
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

console.log("Ekospeak is running!");
