# Ekospeak

Ekospeak is a Telegram bot for translating messages into a language you choose. It gives you a natural translation first, with optional literal and contextual versions. For Japanese, Chinese, and Korean, it can also include a pronunciation guide. Ekospeak is an independently developed personal software project. It is not affiliated with other organisations or projects using similar names.

## What it can do

- Choose a target language from the menu, or pass its code to `/translate`.
- Get a natural translation, then ask for a literal version or a context-aware version with the buttons.
- Include context with `| context:` when translating. Context is needed for the contextual version.
- Specify a source and target language when the result may be ambiguous.
- Refine supported translations with a preset tone or your own short instruction.
- Choose whether pronunciation guides appear for Japanese, Chinese, and Korean translations.
- See the detected source language and target language in the translation heading.
- Try MyMemory if DeepL is temporarily unavailable for a standard translation.

## Getting started

### You will need

- Node.js 20 or later
- A Telegram bot token from [BotFather](https://t.me/BotFather)
- A [DeepL API key](https://www.deepl.com/pro-api)

### Set it up

```bash
git clone YOUR_REPOSITORY_URL
cd Ekospeak
npm install
```

Create a `.env` file in the project folder:

```env
BOT_TOKEN=your_telegram_bot_token
DEEPL_API_KEY=your_deepl_api_key
```

Keep the `.env` file private; it should not be committed to the repository.

Start the bot in development mode:

```bash
npm run dev
```

To compile and run the production build:

```bash
npm run build
npm start
```

## Using the bot

Open a chat with your bot and run `/start` to choose a default target language. After that, send a message directly to translate it.

You can also specify a language for an individual request:

```text
/translate ES Hello, how are you?
/translate JA Good morning!
/translate FR ES Bonjour, comment allez-vous?
```

Add context after `| context:` when it helps clarify the meaning:

```text
/translate ES It's a wrap | context: the filming has finished
```

The natural version is sent first. Use the buttons below it for a literal version or a contextual version when you supplied context. When refinement is available, use **Refine translation** to choose a formal, casual, friendly, or professional tone, or enter a custom instruction.

Use `/settings` to turn pronunciation guides on or off. The preference applies to the current bot process.

## Libraries and services used

| Library or service | How Ekospeak uses it |
|---|---|
| [grammY](https://grammy.dev/) | Receives Telegram updates, sends replies, and builds the language and translation buttons. |
| [DeepL API](https://www.deepl.com/pro-api) | Translates text, applies the requested style, and provides the supported language list. |
| [MyMemory Translation API](https://mymemory.translated.net/doc/spec.php) | Backup provider for the natural, single-result translation flow. |
| [Kuroshiro](https://github.com/hexenq/kuroshiro) and [kuroshiro-analyzer-kuromoji](https://www.npmjs.com/package/kuroshiro-analyzer-kuromoji) | Convert Japanese text to Hepburn romaji. |
| [pinyin-pro](https://www.npmjs.com/package/pinyin-pro) | Converts Chinese text to Hanyu Pinyin. |
| [@romanize/korean](https://www.npmjs.com/package/@romanize/korean) | Romanizes Korean text. |
| [transliteration](https://www.npmjs.com/package/transliteration) | General transliteration fallback used by the transliteration service for other configured language codes. |
| [dotenv](https://www.npmjs.com/package/dotenv) | Loads local environment variables from `.env`. |
| TypeScript and Node.js | Type-check and run the application. |

### Project modules

- `src/bot.ts` handles Telegram commands, language selection, and replies.
- `src/translation/` validates requests, calls the translation providers, formats errors, and manages temporary sessions for the inline buttons.
- `src/providers/` contains the DeepL language and translation adapters, the MyMemory adapter, and the specialist transliteration providers.
- `src/transliteration/` defines the transliteration request/result types and selects the right provider.
- `src/test/` contains manual checks. The provider checks make live API requests; there is no automated test suite configured yet.

## Things I learned

Building Ekospeak gave me more practice working with APIs, refining my TypeScript syntax, and trying out libraries. I learned to read API documentation closely and check the actual responses, since the returned data affects how each integration needs to be written.

The hardest part was researching the modules and APIs, understanding their request and response formats, and deciding which tools fit the project. The general transliteration library was convenient, but its results were not as strong as language-specific tools. Adding a dedicated library for every language would take more time, so the bot currently has specialist pronunciation support for Japanese, Chinese, and Korean.

The pronunciation feature is intended as a helpful extra for reading translated text. The specialist modules do most of the language-specific work; the bot passes text to them and formats the result for Telegram.

## FAQ

- **Is Ekospeak hosted?** Not yet. I am still looking at hosting options and their costs while I decide how much to invest in the project.
- **When does the bot use MyMemory?** It tries MyMemory for a standard translation if DeepL has a network error, is unavailable, or is rate-limited. MyMemory is a basic fallback; I have not explored its features as much as DeepL, and it does not provide the styled translation flow.
- **Why is DeepL still required?** The language menu and styled translations use DeepL. MyMemory is only a fallback for the standard translation request.
- **Why is there a contextual option only when I provide context?** Context is needed to tell the translator what meaning or situation to use. Without it, the bot only offers a literal alternative.
- **Which languages have pronunciation guides?** The bot currently shows specialist pronunciation guides for Japanese, Chinese, and Korean. Other transliteration providers are available in the service, but are not shown in the bot yet.
- **How do tone and custom refinements work?** The bot sends refinement instructions to DeepL along with the original text. Tone refinements use preset instructions; custom refinements accept a short instruction from the user.
- **Can I turn off pronunciation guides?** Yes. Run `/settings` and use the inline button to turn the guides on or off.
- **What should I check if the bot does not respond?** Make sure the bot process is running and that `BOT_TOKEN` and `DEEPL_API_KEY` are set in the local `.env` file.
- **Are my language preference and translation history saved?** No. Language preferences, pronunciation settings, and short-lived translation sessions are kept in memory and are cleared when the bot restarts. The bot does not keep a persistent translation history.
- **Why not use Hugging Face transformers for context detection?** This started as a personal project, and my laptop cannot run those models smoothly. I did not want to compromise the bot's responsiveness, so context is used only when the user provides it.

Have another question you would like covered? Send it along and I can add it here.

## Limitations and next steps

- Translation quality and available target languages depend on DeepL and MyMemory.
- The language menu and styled translations require a working DeepL API key.
- Language preferences and translation sessions are held in memory, so they reset when the bot restarts.
- The general transliteration provider is available through the service, but the bot currently displays pronunciation guides only for Japanese, Chinese, and Korean.
- The checks in `src/test/` are manual scripts, not an automated test suite.
- Before making the bot public, consider adding per-user request limits to reduce API abuse and unexpected provider costs.
- The bot needs to stay running to receive Telegram updates.

## Contributing

Suggestions, bug reports, and pull requests are welcome.

## License

This project is released under the MIT License. See the [LICENSE](./LICENSE) file for details.
