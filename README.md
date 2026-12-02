# 🌍 LinguaBot

**A multilingual Telegram translation assistant.**

LinguaBot is a Telegram bot designed to make multilingual communication easier through accessible text translation, with plans to introduce multiple translation styles, pronunciation assistance and language-learning features.

The project is being developed with an emphasis on translation quality, usability and extensibility.

> 🚧 **Status: Early Development**
>
> LinguaBot currently supports basic text translation. Additional features are under development.

## ✨ Features

### Available
- Telegram bot integration using grammY.
- Text translation through the MyMemory Translation API.
- Automatic source-language detection.
- User-defined target languages.
- Basic error handling for translation requests.

### Planned
- **Multiple translation styles**
  - Literal: preserve the original wording and structure.
  - Natural: produce fluent, everyday translations.
  - Contextual: adapt translations to user-provided context.
- Pronunciation assistance through text-to-speech.
- Voice message transcription and translation.
- Translation history and user preferences.
- Expanded language-learning capabilities.

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| TypeScript | Main programming language |
| Node.js | Runtime environment |
| grammY | Telegram Bot framework |
| MyMemory API | Translation provider |
| dotenv | Environment variable management |

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) installed.
- A Telegram account.
- A Telegram bot token obtained through [BotFather](https://t.me/BotFather).

### 1. Clone the repository

```bash
git clone YOUR_REPOSITORY_URL
cd lingua-bot
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file in the project root:

```env
BOT_TOKEN=your_telegram_bot_token
```

Never commit your `.env` file or expose your bot token publicly.

### 4. Run the development server

```bash
npm run dev
```

Your bot should now be running and ready to receive Telegram messages.

### 5. Build the project

```bash
npm run build
```

### 6. Run the production build

```bash
npm start
```

## 💬 Usage

Start a conversation with your bot on Telegram.

| Command | Description |
|---|---|
| `/start` | Start the bot |
| `/help` | Display available commands |
| `/translate <language> <text>` | Translate text into the specified language |

**Example:**

```text
/translate es Hello, how are you?
```

The bot will return the translated text in Spanish.

Other examples:

```text
/translate ja Good morning!
/translate fr Thank you!
```

## 📁 Project Structure

```text
lingua-bot/
├── src/
│   ├── bot.ts
│   └── providers/
│       └── translation/
│           ├── myMemory.provider.ts
│           └── translation.types.ts
├── .env
├── .gitignore
├── package.json
├── package-lock.json
└── tsconfig.json
```

## 🧩 Architecture

LinguaBot uses a modular structure to separate Telegram interactions from translation-provider logic.

This makes it easier to introduce additional translation providers and eventually support other input methods, such as voice messages, without coupling the translation engine to Telegram.

## 🗺️ Roadmap

- [x] Telegram bot foundation
- [x] Basic translation integration
- [x] Translation request abstraction
- [ ] Multiple translation styles
- [ ] Asynchronous translation processing
- [ ] Text-to-speech pronunciation
- [ ] User preferences and translation history
- [ ] Voice message translation
- [ ] Deployment

## ⚠️ Limitations

LinguaBot is currently in early development.

- Translation quality depends on the external translation provider.
- Not all language pairs may be supported.
- Translation alternatives and pronunciation features are not yet available.
- The development version requires the bot process to remain running.

## 🤝 Contributing

Contributions, suggestions and bug reports are welcome.

If you have an idea for improving LinguaBot, feel free to open an issue or submit a pull request.

## 📄 License

A license has not yet been selected. Licensing terms will be added before the project is distributed as an open-source release.