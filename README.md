# Ekospeak

[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-ES2022-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Telegram Bot](https://img.shields.io/badge/Telegram%20bot-grammY-26A5E4)](https://grammy.dev/)

Ekospeak is a TypeScript Telegram bot for translating messages and exploring vocabulary. It combines natural, context-aware translation with a separate word-by-word breakdown and pronunciation guides for selected languages.

I built Ekospeak to explore how translation tools could support language learning, rather than simply converting one sentence into another.

## Features

| Feature | What it does |
|---|---|
| Natural translation | Uses DeepL as the primary translation provider. Source language can be detected automatically or specified through `/translate`. |
| MyMemory fallback | Uses MyMemory when DeepL encounters selected temporary failures, such as network errors, provider outages or rate limits. Fallback results are labelled, and users are informed when supplied context has not been applied. |
| Translation context | Accepts optional context through `/translate`. This helps DeepL distinguish between different meanings of the same expression. |
| Word Breakdown | Splits text into individual tokens using `Intl.Segmenter` and translates them independently through DeepL. |
| Pronunciation guides | Provides Japanese romaji, Chinese Hanyu Pinyin and Korean romanisation alongside supported translations. |
| Translation refinement | Allows users to request formal, casual, friendly or professional tones, or provide their own refinement instructions. |
| Language preferences | Lets users select a preferred target language through `/start`, or specify a language for an individual request. |
| User settings | Allows users to toggle pronunciation guides through `/settings`. |

Language availability and refinement support depend on DeepL. Its supported language list is fetched dynamically and cached in memory for 24 hours.

Custom refinement is currently available for German, English, Spanish, French, Italian, Japanese, Korean and Chinese.

MyMemory is only used as a fallback for natural translation. It does not support the context or refinement behaviour provided by DeepL.

## Telegram usage

Start the bot using `/start` and select a preferred target language. Once selected, you can send messages directly for translation.

Alternatively, use `/translate` to specify the language:

```text
/translate ES Hello, how are you?

/translate FR ES Bonjour, comment allez-vous?

/translate ES It's a wrap | context: the filming has finished
```

The first example specifies a target language. The second specifies both the source and target languages. The third provides additional context to help clarify the intended meaning.

After receiving a translation, users can access **Word Breakdown** or **Refine translation** where supported.

Other available commands:

| Command | Purpose |
|---|---|
| `/start` | Open the language selection menu |
| `/help` | Display usage instructions |
| `/translate` | Translate text into a specified language |
| `/settings` | Manage pronunciation preferences |

## Architecture

Ekospeak uses a modular structure to separate Telegram interactions, translation logic, external providers and transliteration.

```mermaid
flowchart TD
    User[Telegram user] <--> Bot[grammY bot layer]

    Bot --> Translation[Translation service]
    Translation --> Validation[Request validation]
    Translation --> DeepL[DeepL provider]
    Translation -. Selected temporary failures .-> MyMemory[MyMemory fallback]

    Bot --> Breakdown[Word Breakdown service]
    Breakdown --> Tokenizer[Intl.Segmenter]
    Breakdown --> WordProvider[DeepL word-batch provider]

    Bot --> Translit[Transliteration service]
    Translit --> Registry[Provider registry]
    Registry --> Specialist[Japanese, Chinese and Korean]
    Registry --> General[General transliteration]

    Bot --- State[(In-memory state)]
```

The main responsibilities are separated as follows:

- **Bot layer (`src/bot.ts`):** Handles grammY commands, messages, inline keyboard callbacks, language selection and user-facing responses. It also coordinates rate limiting and temporary user state.
- **Translation layer (`src/translation/`):** Handles request validation, provider selection, error handling, translation sessions, rate limiting and Word Breakdown.
- **Provider layer (`src/providers/`):** Contains the integrations with DeepL, MyMemory and the transliteration libraries.
- **Transliteration layer (`src/transliteration/`):** Selects the appropriate provider based on the target language.

For a more detailed breakdown of the application flow and individual modules, see [`docs/architecture.md`](docs/architecture.md).

## Learning through implementation

### Natural translation and vocabulary have different jobs

I initially explored offering both natural and literal translation. During testing, I found that the two often produced identical or very similar results. This meant that the distinction did not consistently provide a separate learning benefit.

I decided to replace the literal-style action with Word Breakdown instead.

The two features now serve different purposes:

- **Natural Translation** helps users understand the overall meaning of a message.
- **Word Breakdown** provides a closer look at individual vocabulary.

A token-level translation is not expected to read like a natural sentence when its individual translations are combined.

### Why Word Breakdown is a separate workflow

Word Breakdown translates tokens independently rather than treating the entire sentence as a translation request.

I used `Intl.Segmenter` to help identify word boundaries, particularly for languages such as Japanese and Chinese, where spaces are not used in the same way as English.

The resulting tokens are submitted to DeepL in batches of up to 50. Their original order is preserved, and punctuation is attached where possible.

There are limitations to this approach. Individual words are translated without the grammatical or sentence context surrounding them. This means that the feature does not explain idioms, identify grammatical relationships or guarantee the intended meaning of an ambiguous word.

I kept it as a separate workflow so that users would not mistake individual vocabulary translations for a complete sentence translation.

### Context is useful, but not a guarantee

During development, I compared translations with and without additional context.

The results showed that context can influence how a phrase is translated, but its effect depends on the text. It does not guarantee a particular translation.

I therefore treated context as an optional hint rather than promising that it would always produce a more accurate result.

### Fallbacks should account for provider differences

DeepL is the primary translation provider, while MyMemory is used for selected temporary failures.

One issue I encountered was that MyMemory did not apply the free-text context supported by DeepL. Silently presenting its output as equivalent would have been misleading.

I addressed this by labelling fallback results and informing users when their supplied context was not applied.

This also means that the fallback is not a complete replacement for DeepL. It is intended to provide an alternative when the primary provider is temporarily unavailable.

### Keeping application state manageable

For the current single-process bot, I use in-memory maps to manage language preferences, pronunciation settings, rate limits and temporary translation sessions.

Translation sessions are associated with their respective Telegram users and expire after 30 minutes. Custom refinement prompts expire after five minutes.

Rate limiting is also applied per Telegram user:

- 5 requests per minute
- 20 requests per hour
- 1 concurrent operation

This is sufficient for the current application, but it has limitations. Restarting the process clears temporary state, and multiple bot instances would not share the same rate limits or preferences.

A persistent shared store would be needed if the application were expanded to support multiple instances.

## Setup

### Prerequisites

- Node.js 20 or later
- npm
- A Telegram bot token from [BotFather](https://t.me/BotFather)
- A DeepL API key with access to the API used by this project

### Installation

Clone the repository:

```powershell
git clone https://github.com/klevinn/linguality.git
Set-Location linguality
```

Install the dependencies:

```powershell
npm.cmd install
```

### Environment variables

Create a `.env` file in the project root:

```env
BOT_TOKEN=your_telegram_bot_token
DEEPL_API_KEY=your_deepl_api_key
```

Keep this file private. It is excluded through `.gitignore`, and credentials should never be committed to the repository.

### Running the bot

Start the development environment:

```powershell
npm.cmd run dev
```

The development command uses `tsx watch` to restart the application when source files change.

Alternatively, compile and run the application:

```powershell
npm.cmd run build
npm.cmd start
```

Ekospeak currently uses Telegram long polling. The process must remain running to receive updates.

## Testing and CI

Ekospeak includes a test runner for checking its core functionality, alongside separate security-focused test suites.

### Running tests locally

```powershell
# Interactive test runner
npm.cmd test

# Deterministic test run for CI
npm.cmd run test:ci

# Security-related test suites
npm.cmd run test:security

# TypeScript compilation and type checking
npm.cmd run build
```

The interactive test runner allows individual test suites to be selected. Some suites make live requests to external providers and require a valid DeepL API key.

The CI test mode avoids relying on live provider responses. It uses controlled test conditions so that the same checks can run consistently in GitHub Actions.

### Continuous integration

GitHub Actions runs the following checks whenever changes are pushed or a pull request is opened:

1. Install dependencies using `npm ci`.
2. Run the automated CI test suite.
3. Run the security-related test suites.
4. Compile the TypeScript project.

This helps catch regressions and compilation errors before changes are merged.

For more information about the test coverage and known limitations, see [`docs/testing.md`](docs/testing.md).

## Security and reliability

I also spent time hardening the application beyond its basic translation functionality.

Some of the safeguards implemented include:

- **Input validation:** Checks translation text, context and language codes before processing requests.
- **Session ownership:** Associates temporary translation sessions with the Telegram user who created them.
- **Session expiry:** Removes expired sessions and limits the number of active entries.
- **Callback validation:** Validates callback data before processing inline keyboard interactions.
- **Rate limiting:** Restricts request frequency and concurrent operations per user.
- **API timeouts:** Prevents external requests from waiting indefinitely.
- **Retry handling:** Retries selected temporary DeepL failures.
- **Provider fallback:** Uses MyMemory for eligible DeepL failures.

A security review was also carried out, covering the application's input handling, external API integrations, session management and dependency inventory.

The review and its findings are documented in [`docs/security-review.md`](docs/security-review.md).

## Project status and possible future work

Ekospeak's core functionality and engineering hardening work are complete. The project currently runs locally and has an automated CI workflow.

There are still areas that could be explored in the future:

- Persistent storage for language preferences and user settings.
- Saved vocabulary and phrase explanations.
- Grammar-learning workflows.
- Flashcards and vocabulary quizzes.
- Shared state if the bot is eventually expanded to multiple instances.
- Deployment and operational monitoring.

These are potential extensions rather than features currently being developed.

## License

Ekospeak is released under the MIT License. See [`LICENSE`](LICENSE) for details.