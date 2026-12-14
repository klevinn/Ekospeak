# Ekospeak — System Architecture

## 1. Overview

Ekospeak is a Telegram-based translation assistant built with TypeScript, Node.js and the grammY framework.

The application provides natural translations, optional translation refinement, word-by-word breakdowns and pronunciation guides through transliteration.

It integrates with external translation providers, using DeepL as its primary provider and MyMemory as a fallback when selected DeepL errors occur.

The application follows a modular architecture, separating Telegram interaction handling, translation logic, transliteration functionality and external provider integrations.

### Technology Stack

| Technology | Purpose |
|---|---|
| TypeScript | Application development |
| Node.js | Runtime environment |
| grammY | Telegram Bot API integration |
| DeepL API | Primary translation provider |
| MyMemory API | Fallback translation provider |
| pinyin-pro | Chinese transliteration |
| Kuroshiro | Japanese transliteration |
| @romanize/korean | Korean transliteration |
| transliteration | General transliteration |
| dotenv | Environment configuration |
| GitHub Actions | CI/CD automation |

## 2. System Architecture

Ekospeak is organised into several internal modules that operate within a single Node.js application.

The Telegram bot acts as the application entry point and coordinates the translation and transliteration services.

### High-Level Architecture

```mermaid
flowchart TD
    User[Telegram User]

    subgraph Application["Ekospeak Application"]
        Bot["Telegram Bot<br/>src/bot.ts"]

        subgraph Translation["Translation Layer"]
            Service["Translation Service"]
            Validation["Request Validation"]
            Sessions["Translation Sessions"]
            RateLimiter["Rate Limiter"]
            WordBreakdown["Word Breakdown Service"]
        end

        subgraph Transliteration["Transliteration Layer"]
            TransService["Transliteration Service"]
            Registry["Provider Registry"]
        end

        subgraph Providers["Provider Layer"]
            DeepL["DeepL Provider"]
            MyMemory["MyMemory Provider"]
            WordProvider["Word Breakdown Provider"]
            LanguageProvider["DeepL Language Provider"]

            Chinese["Chinese Provider"]
            Japanese["Japanese Provider"]
            Korean["Korean Provider"]
            General["General Provider"]
        end
    end

    subgraph External["External Services"]
        Telegram["Telegram Bot API"]
        DeepLAPI["DeepL API"]
        MyMemoryAPI["MyMemory API"]
    end

    User <--> Telegram
    Telegram <--> Bot

    Bot --> Service
    Bot --> WordBreakdown
    Bot --> TransService
    Bot --> Sessions
    Bot --> RateLimiter
    Bot --> LanguageProvider

    Service --> Validation
    Service --> DeepL
    Service --> MyMemory

    WordBreakdown --> Validation
    WordBreakdown --> WordProvider

    TransService --> Registry
    Registry --> Chinese
    Registry --> Japanese
    Registry --> Korean
    Registry --> General

    DeepL --> DeepLAPI
    MyMemory --> MyMemoryAPI
    WordProvider --> DeepLAPI
    LanguageProvider --> DeepLAPI
```

The translation and transliteration layers coordinate their respective functionality, while the provider modules handle communication with external services or language-specific libraries.

## 3. Project Structure

The source code is organised into the following directories:

```text
src/
├── bot.ts
│
├── providers/
│   ├── deepl-languages.provider.ts
│   ├── deepl.provider.ts
│   ├── my-memory.provider.ts
│   ├── word-breakdown.provider.ts
│   │
│   └── transliteration/
│       ├── chinese.provider.ts
│       ├── general.provider.ts
│       ├── japanese.provider.ts
│       └── korean.provider.ts
│
├── test/
│   ├── test-callback-validation.ts
│   ├── test-rate-limiter.ts
│   ├── test-runner.ts
│   └── test-translation-session.ts
│
├── translation/
│   ├── callback-validation.ts
│   ├── error-messages.ts
│   ├── errors.ts
│   ├── language-keyboard.ts
│   ├── rate-limiter.ts
│   ├── service.ts
│   ├── translation-session.ts
│   ├── types.ts
│   ├── validation.ts
│   ├── word-breakdown.service.ts
│   └── word-tokeniser.ts
│
└── transliteration/
    ├── registry.ts
    ├── service.ts
    └── types.ts
```

### 3.1 Application Entry Point

**`src/bot.ts`**

The main entry point of Ekospeak.

Responsibilities include:

- Initialising the Telegram bot.
- Registering commands and message handlers.
- Handling inline keyboard callbacks.
- Managing user language and pronunciation preferences.
- Coordinating translation and transliteration requests.
- Applying rate-limiting middleware.
- Managing pending custom refinement prompts.
- Handling application-level errors.

### 3.2 Translation Layer

**`src/translation/`**

Contains the core translation logic and supporting functionality.

| Module | Responsibility |
|---|---|
| `service.ts` | Coordinates translation, retries, fallback and refinement |
| `types.ts` | Defines translation-related interfaces and types |
| `validation.ts` | Validates translation requests and supported languages |
| `translation-session.ts` | Creates and retrieves translation sessions |
| `callback-validation.ts` | Validates Telegram callback data |
| `rate-limiter.ts` | Controls request frequency and concurrency |
| `word-breakdown.service.ts` | Coordinates word-by-word translation |
| `word-tokeniser.ts` | Extracts individual words from input text |
| `language-keyboard.ts` | Builds language selection keyboards |
| `errors.ts` | Defines structured translation errors |
| `error-messages.ts` | Maps application errors to user-facing messages |

### 3.3 Transliteration Layer

**`src/transliteration/`**

Coordinates pronunciation and transliteration functionality.

| Module | Responsibility |
|---|---|
| `service.ts` | Main transliteration entry point |
| `registry.ts` | Selects the appropriate language provider |
| `types.ts` | Defines transliteration request and result structures |

### 3.4 Provider Layer

**`src/providers/`**

Contains implementations for external API integrations and language-specific processing.

| Provider | Responsibility |
|---|---|
| `deepl.provider.ts` | Primary translation through DeepL |
| `deepl-languages.provider.ts` | Retrieves and caches supported languages |
| `my-memory.provider.ts` | Fallback translation through MyMemory |
| `word-breakdown.provider.ts` | Translates batches of individual words through DeepL |
| `chinese.provider.ts` | Chinese transliteration using Hanyu Pinyin |
| `japanese.provider.ts` | Japanese transliteration using Hepburn Romaji |
| `korean.provider.ts` | Korean romanisation |
| `general.provider.ts` | General-purpose transliteration |

## 4. Application Flow

### 4.1 Telegram Message Handling

The application receives Telegram updates through grammY.

Depending on the update type, different handlers are responsible for processing the request.

The main interaction paths include:

- `/start`: Displays the language selection menu.
- `/help`: Displays usage instructions.
- `/settings`: Displays pronunciation preferences.
- `/translate`: Processes a manually specified translation request.
- Text messages: Translates messages using the user's preferred target language.
- Callback queries: Handles language selection, pagination, word breakdown and refinement actions.

Rate-limiting middleware is applied before the relevant translation operations are processed.

### 4.2 Translation Request Sequence

The following sequence illustrates a standard translation request.

```mermaid
sequenceDiagram
    actor User
    participant Telegram
    participant Bot as bot.ts
    participant Limiter as Rate Limiter
    participant Service as Translation Service
    participant Validation
    participant DeepL as DeepL Provider
    participant MyMemory as MyMemory Provider

    User->>Telegram: Send translation request
    Telegram->>Bot: Deliver update
    Bot->>Limiter: Check request limits

    alt Request limit exceeded
        Limiter-->>Bot: Reject request
        Bot-->>User: Rate limit message
    else Request allowed
        Limiter-->>Bot: Allow request
        Bot->>Service: translate(request)
        Service->>Validation: Validate request
        Validation-->>Service: Validation result

        Service->>DeepL: Translate text
        DeepL->>DeepL: Send API request

        alt DeepL succeeds
            DeepL-->>Service: Translation result
        else Retryable DeepL failure
            Service->>DeepL: Retry once
            alt Retry succeeds
                DeepL-->>Service: Translation result
            else Fallback eligible
                Service->>MyMemory: Attempt fallback
                MyMemory-->>Service: Fallback result
            end
        else Non-fallback error
            DeepL-->>Service: Translation error
        end

        Service-->>Bot: Translation result
        Bot->>Bot: Generate pronunciation guide if enabled
        Bot-->>Telegram: Send translation response
        Telegram-->>User: Display result
        Bot->>Limiter: Release request slot
    end
```

The service validates requests before contacting translation providers.

DeepL is attempted first. Selected transient failures are retried once. If the final error qualifies for fallback, MyMemory is attempted.

The fallback does not apply the supplied context or DeepL-specific refinement instructions.

## 5. Translation Architecture

### 5.1 Translation Service

The translation service acts as the main coordinator for translation operations.

It provides the following functions:

- `translate()`
- `translateStyle()`
- `translateAllStyles()`
- `refineTranslation()`

The service is responsible for:

- Validating translation requests.
- Calling the DeepL provider.
- Applying retry behaviour.
- Attempting MyMemory fallback when eligible.
- Returning structured translation results.
- Handling tone and custom instruction refinement.

Translation styles and tones are represented using TypeScript types.

The current default translation style is natural translation.

Supported refinement tones include:

- Formal
- Casual
- Friendly
- Professional

Custom instructions are supported for selected target languages.

### 5.2 DeepL Integration

DeepL is the primary translation provider.

The provider is responsible for:

- Sending translation requests.
- Supplying source and target language parameters.
- Applying translation style, tone and custom instructions where supported.
- Handling request timeouts.
- Mapping HTTP errors to application errors.
- Validating API responses.

The provider uses the DeepL API through HTTPS requests.

### 5.3 MyMemory Fallback

MyMemory provides fallback translation when selected DeepL errors occur.

The fallback mechanism is coordinated by the translation service rather than the Telegram bot.

Fallback is attempted for:

- Network errors.
- Request timeouts.
- Provider unavailability.
- Rate-limit errors.

The fallback result identifies MyMemory as the provider.

Context is not applied during fallback translation.

### 5.4 Language Support

The DeepL language provider retrieves supported source and target languages.

It implements:

- A 24-hour language cache.
- Shared in-flight requests to prevent duplicate API calls.
- Response validation before caching.
- Use of the last successfully validated cache when refreshing fails.

This avoids unnecessary language-list requests while maintaining a fallback when the provider is temporarily unavailable.

## 6. Word Breakdown Architecture

Word breakdown provides individual word translations rather than translating the entire sentence as one unit.

The workflow is divided into two main components.

**Word Breakdown Service**

`src/translation/word-breakdown.service.ts`

Responsibilities:

- Validates the original translation request.
- Tokenises the input into individual words.
- Rejects input that produces no translatable words.
- Requests word translations from the provider.
- Checks that every original word has a corresponding translation.
- Constructs the final word breakdown result.

**Word Breakdown Provider**

`src/providers/word-breakdown.provider.ts`

Responsibilities:

- Sends individual words to DeepL.
- Processes words in batches of up to 50.
- Validates each API response.
- Checks that the returned translation count matches the requested batch.
- Collects the translated words and detected source language.

### Word Breakdown Sequence

```mermaid
sequenceDiagram
    actor User
    participant Bot as bot.ts
    participant Session as Translation Session
    participant Service as Word Breakdown Service
    participant Tokeniser as Word Tokeniser
    participant Provider as Word Breakdown Provider
    participant DeepL

    User->>Bot: Select Word Breakdown
    Bot->>Session: Retrieve translation session
    Session-->>Bot: Original translation request
    Bot->>Service: getWordBreakdown(request)
    Service->>Tokeniser: Tokenise original text
    Tokeniser-->>Service: Individual words
    Service->>Provider: Translate words
    Provider->>DeepL: Send batches of up to 50 words
    DeepL-->>Provider: Word translations
    Provider-->>Service: Translated words
    Service->>Service: Validate translation count
    Service-->>Bot: Word breakdown result
    Bot-->>User: Display word-by-word translations
```

Each word is translated independently. Consequently, individual word translations may not form a natural sentence when combined.

## 7. Transliteration Architecture

Transliteration generates pronunciation representations for translated text.

It is separate from the main translation process and is triggered by the Telegram bot when pronunciation guides are enabled.

The transliteration service receives a request containing:

- The translated text.
- The target language.

The registry selects an appropriate provider based on the language code.

### Provider Selection

| Language | Provider | System |
|---|---|---|
| Chinese (ZH) | Chinese provider | Hanyu Pinyin |
| Japanese (JA) | Japanese provider | Hepburn Romaji |
| Korean (KO) | Korean provider | Romanisation |
| Other supported languages | General provider | General transliteration |

The Japanese provider initialises Kuroshiro and its Kuromoji analyser before performing transliteration.

The initialisation promise is reused to avoid repeated initialisation during the application's lifetime.

The transliteration service returns a structured result containing the original text, transliterated text, language and transliteration system.

## 8. State Management

Ekospeak currently uses in-memory JavaScript `Map` objects for temporary application state.

### 8.1 Translation Sessions

Translation sessions are managed through `translation-session.ts`.

They allow subsequent actions, such as word breakdown and refinement, to reference an earlier translation request.

Sessions use UUID-based identifiers and are associated with individual Telegram user IDs.

The implementation includes:

- Session ownership checks.
- Session expiration.
- A maximum session count.
- Expired session cleanup.

### 8.2 User Preferences

The Telegram bot maintains user preferences in memory.

These include:

- Preferred target languages.
- Pronunciation guide settings.

These preferences are not currently persisted to a database.

### 8.3 Pending Custom Refinements

Custom refinement prompts are temporarily associated with individual users.

The application tracks:

- The original translation session.
- The Telegram chat ID.
- The prompt message ID.
- The prompt expiration time.

Custom refinement prompts expire after five minutes.

The application also enforces a maximum number of pending prompts and consumes the pending prompt before starting the refinement request.

### 8.4 Rate Limiting

Rate limiting is implemented through `rate-limiter.ts`.

The current configuration includes:

- Five requests per minute.
- Twenty requests per hour.
- One concurrent operation per user.

The rate limiter tracks requests by Telegram user ID.

Request slots are released after processing, including when an operation fails.

The current implementation is process-local and does not share rate-limit state across multiple application instances.

## 9. Error Handling and Reliability

Ekospeak uses structured translation errors to represent failures consistently.

The error-handling system covers:

- Invalid input.
- Unsupported languages.
- Authentication failures.
- API rate limits.
- Usage quota errors.
- Network failures.
- Request timeouts.
- Provider unavailability.
- Invalid or incomplete provider responses.
- Empty translations.

Provider-specific errors are converted into application-level errors.

The translation service applies a bounded retry policy to selected transient DeepL failures.

When fallback is eligible, MyMemory is attempted after the DeepL retry policy is exhausted.

The Telegram bot uses the error-message module to display appropriate user-facing messages.

## 10. Testing and CI/CD

Ekospeak uses a dedicated test directory under `src/test/`.

The test runner supports both interactive local testing and non-interactive CI execution.

Current test files include:

- `test-runner.ts`
- `test-translation-session.ts`
- `test-callback-validation.ts`
- `test-rate-limiter.ts`

### Available Commands

| Command | Purpose |
|---|---|
| `npm test` | Runs the interactive test runner |
| `npm run test:ci` | Runs the CI-compatible test runner |
| `npm run test:security` | Runs session, callback and rate-limiter tests |
| `npm run build` | Compiles the TypeScript application |
| `npm run dev` | Starts the development process |
| `npm start` | Starts the compiled application |

### Continuous Integration

GitHub Actions is used to automate testing and compilation.

The workflow is triggered by pushes and pull requests.

The pipeline performs the following steps:

1. Checks out the repository.
2. Sets up Node.js.
3. Installs dependencies using `npm ci`.
4. Runs the automated CI test suite.
5. Runs the security test suite.
6. Builds the TypeScript application.

This helps identify test failures and compilation issues before changes are integrated.

## 11. Configuration and Deployment

The application uses environment variables to manage configuration and external API credentials.

The main environment variables include:

| Variable | Purpose |
|---|---|
| `BOT_TOKEN` | Telegram Bot API authentication |
| `DEEPL_API_KEY` | DeepL API authentication |

Environment variables are loaded through `dotenv/config`.

The TypeScript compiler is configured to:

- Use the NodeNext module system.
- Target ES2022.
- Enable strict type checking.
- Compile source files from `src/` into `dist/`.

The compiled application is started through `node dist/bot.js`.

Deployment infrastructure and persistent storage are not part of the current architecture described here.

## 12. Architectural Limitations and Future Improvements

The current architecture provides a modular foundation, but several limitations remain.

### In-Memory State

Sessions, preferences, pending refinement prompts and rate-limit data are stored in memory.

This means:

- Application state is lost after a restart.
- User preferences are not persistent.
- Multiple application instances do not share state.
- Rate limiting is not globally coordinated.

### External Provider Dependencies

Translation and language-list functionality depend on external provider availability.

Retries, timeouts and fallback handling reduce the impact of temporary failures but cannot eliminate external service downtime.

### Future Improvements

Potential architectural improvements include:

- Introducing persistent storage for user preferences and translation sessions.
- Shared rate limiting for multi-instance deployments.
- More comprehensive integration testing.
- Centralised monitoring and operational logging.
- Deployment automation.
- Additional provider integrations where appropriate.

These improvements can be introduced as the project evolves without requiring the entire application architecture to be redesigned.

## 13. Conclusion

Ekospeak uses a modular TypeScript architecture that separates Telegram interaction handling, translation orchestration, transliteration functionality and provider integrations.

This separation helps keep application responsibilities organised and makes individual components easier to maintain, test and extend.

The architecture currently supports translation, fallback handling, word breakdown, refinement and pronunciation guides within a single Node.js application.

The documented structure provides a foundation for future improvements, particularly persistent storage, monitoring and deployment.