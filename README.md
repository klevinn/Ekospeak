# Ekospeak

[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-ES2022-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![grammY](https://img.shields.io/badge/Telegram%20bot-grammY-26A5E4)](https://grammy.dev/)

Ekospeak is a TypeScript Telegram bot for translating messages and exploring vocabulary. It combines natural, context-aware translation with a deliberately separate word-by-word breakdown and pronunciation guides for selected languages.

## Features

| Feature | What it does |
|---|---|
| Natural translation | Uses DeepL to produce the default translation. Source language can be detected automatically or supplied with `/translate`. |
| MyMemory fallback | Tries MyMemory if DeepL reports a network error, temporary provider outage, or rate limit. The bot labels fallback results; if context was supplied, it warns that MyMemory did not apply it. |
| Context | Add `\| context:` to a `/translate` request. Context is passed to DeepL to help disambiguate meaning; it is not included in Word Breakdown. |
| Word Breakdown | Uses `Intl.Segmenter` to split text into individual tokens, then asks DeepL to translate those tokens independently. Punctuation is attached to neighboring tokens where possible; whitespace is not translated. |
| Pronunciation | Adds Japanese romaji, Chinese Hanyu Pinyin, or Korean romanization to supported translations. Pronunciation is enabled by default and can be toggled with `/settings`. |
| Translation refinement | For supported target languages, choose a formal, casual, friendly, or professional tone, or reply to a prompt with a custom instruction. DeepL receives the refinement instructions. |
| Language preferences | `/start` opens a target-language picker. The selected language is used when sending text directly; `/translate` can specify a language for an individual request. |

Language availability and refinement support depend on DeepL. The language list is fetched from DeepL and cached in memory for 24 hours. Custom refinement is exposed for German, English, Spanish, French, Italian, Japanese, Korean, and Chinese. MyMemory is only a fallback for natural translation; it does not provide the context or refinement behavior of DeepL.

### Telegram usage

Start the bot with `/start` and choose a target language, then send a message. Or use a command:

```text
/translate ES Hello, how are you?
/translate FR ES Bonjour, comment allez-vous?
/translate ES It's a wrap | context: the filming has finished
```

The first form specifies a target; the second supplies source and target language codes. Add context after `| context:` when it is useful. After a translation, use **Word Breakdown** to inspect individual tokens or **Refine translation** to request a tone or custom refinement where supported. Use `/help` for the bot's in-chat instructions.

## Architecture

```mermaid
flowchart TD
    User[Telegram user] <--> Bot[grammY bot layer]
    Bot --> Translation[Translation service]
    Translation --> Validation[Request validation and DeepL language support]
    Translation --> DeepL[DeepL provider]
    Translation -. eligible temporary failures .-> MyMemory[MyMemory fallback provider]
    Bot --> Breakdown[Word Breakdown service]
    Breakdown --> Tokenizer[Intl.Segmenter tokenizer]
    Breakdown --> WordProvider[DeepL word-batch provider]
    Bot --> Translit[Transliteration service]
    Translit --> Registry[Language provider registry]
    Registry --> Specialist[Japanese, Chinese, Korean providers]
    Registry --> General[General transliteration provider]
    Bot --- State[(In-memory preferences, rate limits, sessions)]
```

- **Bot layer — `src/bot.ts`:** Handles grammY commands, messages, inline keyboard callbacks, language selection, result formatting, and user-facing errors. It also coordinates rate limiting and short-lived per-user state.
- **Translation layer — `src/translation/`:** Defines typed request/result contracts; validates text, context, and language codes; selects fallback behavior; formats errors; and implements translation sessions, rate limits, tokenization, and the Word Breakdown workflow.
- **Translation providers — `src/providers/`:** Adapt DeepL and MyMemory APIs. DeepL requests include optional source language and context; its translation endpoint is called with `fetch`. MyMemory returns a natural result without context.
- **Word Breakdown:** The tokenizer uses `Intl.Segmenter` with the supplied source-language code (or `und` if omitted). Each word-like token is sent independently to DeepL in batches of up to 50. The workflow preserves token order and attaches punctuation where supported, but does not group adjacent words, supply grammatical context, or interpret idioms. It is not a sentence translation mode.
- **Transliteration — `src/transliteration/`:** A registry prefers specialist providers for Japanese, Chinese, and Korean, and otherwise selects a general transliteration provider. The service supports TA, HI, and AR through the general provider too, but the Telegram bot currently displays pronunciation only for JA, ZH, and KO.
- **Temporary state:** Preferences and active rate-limit records are held in process memory. Translation action sessions are associated with their Telegram user, expire after 30 minutes, and are capped at 1,000 entries. Custom-refinement prompts expire after five minutes.
- **Errors and validation:** Translation inputs are checked against DeepL's supported language list, with limits of 10,000 characters for text and 2,000 for context. Provider errors are mapped to translation error codes where implemented and translated into user-facing messages. API calls use 15-second timeouts.
- **Rate limiting:** Translation requests, Word Breakdown, tone refinements, and custom-refinement replies are limited per Telegram user to 5 requests per minute, 20 per hour, and one concurrent operation. The in-memory limiter is process-local; it does not coordinate limits across multiple bot instances.

## Learning through implementation

### Natural translation and vocabulary have different jobs

I initially explored offering both natural and literal translation. In trials, the two often produced identical or very similar output, so the distinction did not consistently give users a separate learning benefit. I replaced the literal-style action with Word Breakdown: **Natural Translation** helps a user understand the overall message, while **Word Breakdown** gives a view of individual vocabulary.

That change is reflected in the current implementation: `TranslationStyle` only contains `"natural"`, and the bot presents Word Breakdown as a separate action. A token-level result is not a literal sentence and is not expected to read naturally when its individual translations are combined.

### Why Word Breakdown is a separate workflow

Word Breakdown is intentionally designed to translate tokens independently. `Intl.Segmenter` helps handle languages such as Japanese and Chinese, where word boundaries are not represented by spaces in the same way as English. DeepL accepts multiple texts in one request, so tokens can be submitted as batches without turning adjacent words into phrase-level input.

This design preserves the order of tokens and attaches punctuation where the tokenizer can. It also intentionally omits sentence context, grammatical analysis, and idiom interpretation. Those omissions make the output useful for examining vocabulary, but also mean it should not be mistaken for a phrase or grammar explanation.

### Validate translation assumptions with experiments

During development I compared translations with and without context and explored whether a literal option would produce meaningfully different results. The practical lesson was that context can influence a translation, but the effect depends on the text and is not guaranteed. That is why context is an optional hint rather than a promise of a particular wording.

These API-based experiments are qualitative, not a reproducible quality benchmark: outputs depend on the provider and are not checked against a stable expected translation. There is also an important limitation in the current checkout: `test-literal.ts` labels scenarios as natural and literal, but calls the natural style for each; the current translation-style type has no literal mode. It should not be used as evidence of a current literal-versus-natural comparison.

### Fallbacks must respect provider differences

DeepL is the primary translation provider; MyMemory is used only for selected temporary DeepL failures. During development I found that MyMemory did not apply DeepL's free-text context. Ekospeak therefore marks fallback output and explicitly warns users when their supplied context was not applied, rather than silently presenting the result as equivalent. Provider selection also remains visible in the translation result type.

### Keep boundaries typed and state proportional to the application

The translation service owns request validation and provider selection, while provider modules own API-specific request and response handling. `TranslationRequest` and `TranslationResult` give those layers a shared contract without making Telegram handlers depend on provider response shapes. Word Breakdown has its own request/result types and service because its tokenization and context rules differ from sentence translation.

For the current single-process bot, maps are sufficient for temporary preferences, rate-limit windows, and short-lived button sessions. The limiter covers request volume and per-user concurrency, which helps control external API usage and prevent a single user from monopolizing the bot. This state is intentionally not durable or shared: a process restart clears it, and multiple replicas would need a shared store to enforce global limits.

## Setup

### Prerequisites

- Node.js 20 or later
- A Telegram bot token from [BotFather](https://t.me/BotFather)
- A DeepL API key with access to the API used by this project

### Install and configure

From PowerShell:

```powershell
git clone https://github.com/klevinn/linguality.git
Set-Location linguality
npm.cmd install
```

Create a `.env` file in the project root:

```env
BOT_TOKEN=your_telegram_bot_token
DEEPL_API_KEY=your_deepl_api_key
```

Keep `.env` private; it is excluded by `.gitignore`. Do not commit credentials.

### Run

```powershell
# Development mode (restarts when source files change)
npm.cmd run dev

# Or compile and run the production output
npm.cmd run build
npm.cmd start
```

The bot starts grammY's long-polling process. Keep the process running to receive Telegram updates.

### Checks and manual scripts

```powershell
# TypeScript compilation and type checking
npm.cmd run build

# Rate-limiter checks (no provider credentials required)
npx.cmd tsx src/test/test-rate-limiter.ts

# Example live-provider check (requires a valid DeepL API key)
npx.cmd tsx src/test/test-word-breakdown.ts
```

Scripts in `src/test/` are standalone checks and experiments, not a configured automated test suite. Several make live API calls and require `DEEPL_API_KEY`. The `npm.cmd test` script is currently a placeholder that exits with an error; run the individual scripts directly instead.

## Project status and roadmap

**Implemented:** Telegram long polling, DeepL natural translation and selected MyMemory fallback, context input, Word Breakdown, Japanese/Chinese/Korean pronunciation, in-memory language and pronunciation preferences, supported tone/custom refinements, temporary sessions, validation, and process-local rate limiting.

**Not implemented; possible future work:**

- More robust structured logging, monitoring, and production/deployment configuration
- Saved vocabulary and phrase or expression explanations
- Grammar-learning workflows
- Flashcards, vocabulary quizzes, and learning-progress tracking
- Shared persistent state for multi-instance deployments

## License

Ekospeak is released under the MIT License. See [LICENSE](./LICENSE).
