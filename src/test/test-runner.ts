import "dotenv/config";

import assert from "node:assert/strict";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

import type { TranslationRequest } from "../translation/types.js";

import { TranslationError } from "../translation/errors.js";
import { validateTranslationRequest } from "../translation/validation.js";
import { translate, translateStyle } from "../translation/service.js";
import { getWordBreakdown } from "../translation/word-breakdown.service.js";
import { tokenizeWords } from "../translation/word-tokeniser.js";
import { acquireRateLimit } from "../translation/rate-limiter.js";

import { transliterateChinese } from "../providers/transliteration/chinese.provider.js";

import { transliterateJapanese } from "../providers/transliteration/japanese.provider.js";

import { transliterateKorean } from "../providers/transliteration/korean.provider.js";

import { transliterate } from "../transliteration/service.js";

// ============================================================
// TYPES
// ============================================================

interface TestCase {
  name: string;
  run: () => Promise<void> | void;
}

interface TestSummary {
  passed: number;
  failed: number;
  skipped: number;
}

interface TestSuite {
  name: string;
  description: string;
  requiresApiKey: boolean;
  tests: TestCase[];
}

// ============================================================
// CONSTANTS
// ============================================================

const TEST_LANGUAGES = [
  {
    lang: "EN",
    name: "English",
    usable_as_source: true,
    usable_as_target: true,
  },
  {
    lang: "ES",
    name: "Spanish",
    usable_as_source: true,
    usable_as_target: true,
  },
  {
    lang: "ZH",
    name: "Chinese",
    usable_as_source: true,
    usable_as_target: true,
  },
  {
    lang: "JA",
    name: "Japanese",
    usable_as_source: true,
    usable_as_target: true,
  },
];

const DEFAULT_REQUEST: TranslationRequest = {
  text: "Hello, how are you?",
  targetLanguage: "ES",
};

const isCiMode = process.argv.includes("--ci");

// ============================================================
// TERMINAL HELPERS
// ============================================================

function printSection(title: string): void {
  console.log("\n" + "=".repeat(58));
  console.log(` ${title}`);
  console.log("=".repeat(58));
}

function printSuccess(message: string): void {
  console.log(`\x1b[32mPASS\x1b[0m ${message}`);
}

function printFailure(message: string): void {
  console.log(`\x1b[31mFAIL\x1b[0m ${message}`);
}

function printSkipped(message: string): void {
  console.log(`\x1b[33mSKIP\x1b[0m ${message}`);
}

function createSummary(): TestSummary {
  return { passed: 0, failed: 0, skipped: 0 };
}

function printSummary(title: string, summary: TestSummary): void {
  printSection(`${title} SUMMARY`);

  const total = summary.passed + summary.failed + summary.skipped;

  console.log(`Passed:  ${summary.passed}`);
  console.log(`Failed:  ${summary.failed}`);
  console.log(`Skipped: ${summary.skipped}`);
  console.log(`Total:   ${total}`);

  if (summary.failed === 0) {
    console.log("\nAll executed tests passed.");
  } else {
    console.log("\nSome tests failed. Review the errors above.");
  }
}

async function runTest(test: TestCase, summary: TestSummary): Promise<void> {
  try {
    await test.run();

    summary.passed++;
    printSuccess(test.name);
  } catch (error) {
    summary.failed++;
    printFailure(test.name);

    console.error(error instanceof Error ? error.message : error);
  }
}

function apiTest(name: string, run: () => Promise<void>): TestCase {
  return { name, run };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

function deeplSuccessResponse(translatedText = "Hola, ¿cómo estás?"): Response {
  return jsonResponse({
    translations: [
      {
        text: translatedText,
        detected_source_language: "EN",
      },
    ],
  });
}

function myMemorySuccessResponse(
  translatedText = "Hola, ¿cómo estás?",
): Response {
  return jsonResponse({
    responseStatus: 200,
    responseData: {
      translatedText,
    },
  });
}

function languageResponse(): Response {
  return jsonResponse(TEST_LANGUAGES);
}

// ============================================================
// 1. VALIDATION TESTS
// ============================================================

async function expectValidationError(
  request: unknown,
  expectedCode: TranslationError["code"],
): Promise<void> {
  await assert.rejects(
    () => validateTranslationRequest(request as TranslationRequest),
    (error: unknown) =>
      error instanceof TranslationError && error.code === expectedCode,
  );
}

async function runValidationTests(): Promise<TestSummary> {
  printSection("VALIDATION TESTS");

  const summary = createSummary();
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env.DEEPL_API_KEY;

  // Language validation requires the API key presence check.
  // Tests use mocked responses, so no real API key is needed.
  process.env.DEEPL_API_KEY = "test-only-dummy-key";

  globalThis.fetch = async () => languageResponse();

  const tests: TestCase[] = [
    {
      name: "Rejects a null request",
      run: async () => {
        await expectValidationError(null, "INVALID_INPUT");
      },
    },
    {
      name: "Rejects non-string translation text",
      run: async () => {
        await expectValidationError(
          { text: 123, targetLanguage: "ES" },
          "INVALID_INPUT",
        );
      },
    },
    {
      name: "Rejects empty translation text",
      run: async () => {
        await expectValidationError(
          { text: "   ", targetLanguage: "ES" },
          "INVALID_INPUT",
        );
      },
    },
    {
      name: "Rejects text exceeding 10,000 characters",
      run: async () => {
        await expectValidationError(
          {
            text: "a".repeat(10_001),
            targetLanguage: "ES",
          },
          "TEXT_TOO_LONG",
        );
      },
    },
    {
      name: "Rejects non-string target language",
      run: async () => {
        await expectValidationError(
          { text: "Hello", targetLanguage: 123 },
          "INVALID_INPUT",
        );
      },
    },
    {
      name: "Rejects empty target language",
      run: async () => {
        await expectValidationError(
          { text: "Hello", targetLanguage: " " },
          "INVALID_INPUT",
        );
      },
    },
    {
      name: "Rejects unsupported target language",
      run: async () => {
        await expectValidationError(
          { text: "Hello", targetLanguage: "XX" },
          "UNSUPPORTED_LANGUAGE",
        );
      },
    },
    {
      name: "Rejects non-string source language",
      run: async () => {
        await expectValidationError(
          {
            text: "Hello",
            targetLanguage: "ES",
            sourceLanguage: 123,
          },
          "INVALID_INPUT",
        );
      },
    },
    {
      name: "Rejects empty source language",
      run: async () => {
        await expectValidationError(
          {
            text: "Hello",
            targetLanguage: "ES",
            sourceLanguage: " ",
          },
          "INVALID_INPUT",
        );
      },
    },
    {
      name: "Rejects unsupported source language",
      run: async () => {
        await expectValidationError(
          {
            text: "Hello",
            targetLanguage: "ES",
            sourceLanguage: "XX",
          },
          "UNSUPPORTED_LANGUAGE",
        );
      },
    },
    {
      name: "Rejects non-string context",
      run: async () => {
        await expectValidationError(
          {
            text: "Hello",
            targetLanguage: "ES",
            context: 123,
          },
          "INVALID_INPUT",
        );
      },
    },
    {
      name: "Rejects empty context",
      run: async () => {
        await expectValidationError(
          {
            text: "Hello",
            targetLanguage: "ES",
            context: " ",
          },
          "MISSING_CONTEXT",
        );
      },
    },
    {
      name: "Rejects context exceeding 2,000 characters",
      run: async () => {
        await expectValidationError(
          {
            text: "Hello",
            targetLanguage: "ES",
            context: "a".repeat(2_001),
          },
          "CONTEXT_TOO_LONG",
        );
      },
    },
    {
      name: "Accepts a valid translation request",
      run: async () => {
        await validateTranslationRequest({
          text: "Hello",
          targetLanguage: "ES",
          sourceLanguage: "EN",
          context: "A casual greeting.",
        });
      },
    },
    {
      name: "Accepts a request without optional fields",
      run: async () => {
        await validateTranslationRequest(DEFAULT_REQUEST);
      },
    },
  ];

  try {
    for (const test of tests) {
      await runTest(test, summary);
    }
  } finally {
    globalThis.fetch = originalFetch;

    if (originalApiKey === undefined) {
      delete process.env.DEEPL_API_KEY;
    } else {
      process.env.DEEPL_API_KEY = originalApiKey;
    }
  }

  printSummary("VALIDATION", summary);
  return summary;
}

// ============================================================
// 2. API RELIABILITY TESTS
// ============================================================

async function runApiReliabilityTests(): Promise<TestSummary> {
  printSection("API RELIABILITY TESTS");

  const summary = createSummary();

  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env.DEEPL_API_KEY;

  // The mocked tests need the provider's API-key presence check
  // to pass. No real external requests are made.
  process.env.DEEPL_API_KEY = "test-only-dummy-key";

  async function mockFetch(
    handler: (url: string, init?: RequestInit) => Promise<Response>,
  ): Promise<void> {
    globalThis.fetch = async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      const url = input instanceof Request ? input.url : input.toString();

      if (url.includes("/v3/languages")) {
        return languageResponse();
      }

      return handler(url, init);
    };
  }

  const tests: TestCase[] = [
    apiTest("Returns a successful DeepL translation", async () => {
      await mockFetch(async (url) => {
        assert.ok(url.includes("deepl"));
        return deeplSuccessResponse();
      });

      const result = await translate(DEFAULT_REQUEST);

      assert.equal(result.provider, "deepl");
      assert.equal(result.translatedText, "Hola, ¿cómo estás?");
      assert.equal(result.contextApplied, false);
    }),

    apiTest("Retries a temporary DeepL server failure once", async () => {
      let deeplCalls = 0;

      await mockFetch(async (url) => {
        if (url.includes("deepl")) {
          deeplCalls++;

          if (deeplCalls === 1) {
            return jsonResponse({}, 503);
          }

          return deeplSuccessResponse();
        }

        throw new Error("Unexpected provider request.");
      });

      const result = await translate(DEFAULT_REQUEST);

      assert.equal(deeplCalls, 2);
      assert.equal(result.provider, "deepl");
    }),

    apiTest(
      "Falls back to MyMemory after repeated DeepL network failures",
      async () => {
        let deeplCalls = 0;
        let myMemoryCalls = 0;

        await mockFetch(async (url) => {
          if (url.includes("deepl")) {
            deeplCalls++;
            throw new TypeError("Simulated network failure.");
          }

          if (url.includes("mymemory")) {
            myMemoryCalls++;
            return myMemorySuccessResponse();
          }

          throw new Error("Unexpected provider request.");
        });

        const result = await translate(DEFAULT_REQUEST);

        assert.equal(deeplCalls, 2);
        assert.equal(myMemoryCalls, 1);
        assert.equal(result.provider, "mymemory");
        assert.equal(result.contextApplied, false);
      },
    ),

    apiTest("Does not retry DeepL HTTP 429 before fallback", async () => {
      let deeplCalls = 0;
      let myMemoryCalls = 0;

      await mockFetch(async (url) => {
        if (url.includes("deepl")) {
          deeplCalls++;
          return jsonResponse({}, 429);
        }

        if (url.includes("mymemory")) {
          myMemoryCalls++;
          return myMemorySuccessResponse();
        }

        throw new Error("Unexpected provider request.");
      });

      const result = await translate(DEFAULT_REQUEST);

      assert.equal(deeplCalls, 1);
      assert.equal(myMemoryCalls, 1);
      assert.equal(result.provider, "mymemory");
    }),

    apiTest(
      "Does not fall back after DeepL authentication failure",
      async () => {
        let deeplCalls = 0;
        let myMemoryCalls = 0;

        await mockFetch(async (url) => {
          if (url.includes("deepl")) {
            deeplCalls++;
            return jsonResponse({}, 401);
          }

          if (url.includes("mymemory")) {
            myMemoryCalls++;
            return myMemorySuccessResponse();
          }

          throw new Error("Unexpected provider request.");
        });

        await assert.rejects(
          () => translate(DEFAULT_REQUEST),
          (error: unknown) =>
            error instanceof TranslationError &&
            error.code === "AUTHENTICATION_FAILED",
        );

        assert.equal(deeplCalls, 1);
        assert.equal(myMemoryCalls, 0);
      },
    ),

    apiTest("Falls back after a DeepL timeout", async () => {
      let deeplCalls = 0;
      let myMemoryCalls = 0;

      await mockFetch(async (url) => {
        if (url.includes("deepl")) {
          deeplCalls++;

          const timeoutError = new Error("Simulated timeout.");
          timeoutError.name = "TimeoutError";

          throw timeoutError;
        }

        if (url.includes("mymemory")) {
          myMemoryCalls++;
          return myMemorySuccessResponse();
        }

        throw new Error("Unexpected provider request.");
      });

      const result = await translate(DEFAULT_REQUEST);

      assert.equal(deeplCalls, 2);
      assert.equal(myMemoryCalls, 1);
      assert.equal(result.provider, "mymemory");
    }),

    apiTest("Returns a combined error when both providers fail", async () => {
      let deeplCalls = 0;
      let myMemoryCalls = 0;

      await mockFetch(async (url) => {
        if (url.includes("deepl")) {
          deeplCalls++;
          return jsonResponse({}, 503);
        }

        if (url.includes("mymemory")) {
          myMemoryCalls++;
          return jsonResponse({}, 503);
        }

        throw new Error("Unexpected provider request.");
      });

      await assert.rejects(
        () => translate(DEFAULT_REQUEST),
        (error: unknown) => {
          assert.ok(error instanceof TranslationError);
          assert.equal(error.code, "PROVIDER_UNAVAILABLE");

          assert.ok(error.cause instanceof AggregateError);
          assert.equal(error.cause.errors.length, 2);

          return true;
        },
      );

      assert.equal(deeplCalls, 2);
      assert.equal(myMemoryCalls, 1);
    }),

    apiTest("Rejects malformed MyMemory responses", async () => {
      await mockFetch(async (url) => {
        if (url.includes("deepl")) {
          return jsonResponse({}, 503);
        }

        if (url.includes("mymemory")) {
          return jsonResponse({
            responseStatus: 200,
            responseData: {},
          });
        }

        throw new Error("Unexpected provider request.");
      });

      await assert.rejects(
        () => translate(DEFAULT_REQUEST),
        (error: unknown) => {
          assert.ok(error instanceof TranslationError);
          assert.equal(error.code, "PROVIDER_UNAVAILABLE");

          assert.ok(error.cause instanceof AggregateError);

          return true;
        },
      );
    }),

    apiTest("Does not retry malformed DeepL responses", async () => {
      let deeplCalls = 0;
      let myMemoryCalls = 0;

      await mockFetch(async (url) => {
        if (url.includes("deepl")) {
          deeplCalls++;
          return jsonResponse({ unexpected: true });
        }

        if (url.includes("mymemory")) {
          myMemoryCalls++;
          return myMemorySuccessResponse();
        }

        throw new Error("Unexpected provider request.");
      });

      await assert.rejects(
        () => translate(DEFAULT_REQUEST),
        (error: unknown) =>
          error instanceof TranslationError &&
          error.code === "EMPTY_TRANSLATION",
      );

      assert.equal(deeplCalls, 1);
      assert.equal(myMemoryCalls, 0);
    }),
  ];

  try {
    for (const test of tests) {
      await runTest(test, summary);
    }
  } finally {
    globalThis.fetch = originalFetch;

    if (originalApiKey === undefined) {
      delete process.env.DEEPL_API_KEY;
    } else {
      process.env.DEEPL_API_KEY = originalApiKey;
    }
  }

  printSummary("API RELIABILITY", summary);
  return summary;
}

// ============================================================
// 3. LIVE TRANSLATION TESTS
// ============================================================

const QUALITY_CASES = [
  {
    id: "IDIOM-001",
    text: "That's not my cup of tea.",
    context:
      "The speaker politely expresses that they do not enjoy a particular activity.",
  },
  {
    id: "AMBIG-001",
    text: "I went to the bank.",
    context: "The speaker went to a financial institution to deposit money.",
  },
  {
    id: "AMBIG-002",
    text: "I sat by the bank.",
    context: "The speaker sat beside the edge of a river.",
  },
  {
    id: "CONV-001",
    text: "That works for me.",
    context: "The speaker is casually agreeing to a proposed meeting time.",
  },
  {
    id: "FORMAL-001",
    text: "We would appreciate your response at your earliest convenience.",
    context: "This sentence appears in a polite professional email.",
  },
  {
    id: "IDIOM-002",
    text: "He spilled the beans.",
    context: "The speaker describes someone accidentally revealing a secret.",
  },
  {
    id: "IDIOM-003",
    text: "I'm feeling under the weather.",
    context: "The speaker is feeling slightly ill and unwell.",
  },
  {
    id: "IDIOM-004",
    text: "She broke the ice.",
    context:
      "The speaker describes someone making people feel more comfortable at an awkward social gathering.",
  },
  {
    id: "CONV-002",
    text: "Give me a hand.",
    context: "The speaker is casually asking someone to help carry some boxes.",
  },
  {
    id: "CONV-003",
    text: "It's up to you.",
    context:
      "The speaker is telling a friend that they can make the final decision.",
  },
];

const translationTests: TestCase[] = [
  apiTest("Basic DeepL translation", async () => {
    const result = await translate(DEFAULT_REQUEST);

    assert.ok(result.translatedText.trim().length > 0);
    assert.equal(result.provider, "deepl");

    console.log("  Translation:", result.translatedText);
  }),

  apiTest("Translation with context", async () => {
    const result = await translate({
      text: "I saw her duck.",
      targetLanguage: "ES",
      context: "The speaker saw a woman's pet duck, which is a bird.",
    });

    assert.ok(result.translatedText.trim().length > 0);
    assert.equal(result.contextApplied, true);

    console.log("  Translation:", result.translatedText);
  }),

  ...QUALITY_CASES.map((testCase) =>
    apiTest(`Quality: ${testCase.id}`, async () => {
      const result = await translateStyle(
        {
          text: testCase.text,
          targetLanguage: "ES",
          context: testCase.context,
        },
        "natural",
      );

      assert.ok(result.translatedText.trim().length > 0);

      console.log("  Input:", testCase.text);
      console.log("  Output:", result.translatedText);
    }),
  ),
];

// ============================================================
// 4. WORD BREAKDOWN TESTS
// ============================================================

const WORD_CASES = [
  {
    name: "Basic English sentence",
    text: "I like apples.",
    sourceLanguage: "EN",
    targetLanguage: "ES",
  },
  {
    name: "Contractions and punctuation",
    text: "I don't understand!",
    sourceLanguage: "EN",
    targetLanguage: "ES",
  },
  {
    name: "Idiom without phrase interpretation",
    text: "It's a piece of cake.",
    sourceLanguage: "EN",
    targetLanguage: "ES",
  },
  {
    name: "Chinese segmentation",
    text: "你好世界",
    sourceLanguage: "ZH",
    targetLanguage: "EN",
  },
  {
    name: "Japanese segmentation",
    text: "こんにちは世界",
    sourceLanguage: "JA",
    targetLanguage: "EN",
  },
];

const wordBreakdownTests: TestCase[] = WORD_CASES.map((testCase) =>
  apiTest(testCase.name, async () => {
    const tokens = tokenizeWords(testCase.text, testCase.sourceLanguage);

    assert.ok(tokens.length > 0);

    const result = await getWordBreakdown({
      text: testCase.text,
      sourceLanguage: testCase.sourceLanguage,
      targetLanguage: testCase.targetLanguage,
    });

    assert.equal(result.words.length, tokens.length);

    result.words.forEach((word, index) => {
      assert.equal(word.originalWord, tokens[index]);
      assert.ok(word.translatedWord.trim().length > 0);

      console.log(`  ${word.originalWord} → ${word.translatedWord}`);
    });
  }),
);

// ============================================================
// 5. TRANSLITERATION TESTS
// ============================================================

const transliterationTests: TestCase[] = [
  {
    name: "Chinese transliteration",
    run: () => {
      const cases = [
        "你好",
        "谢谢",
        "我喜欢学习中文。",
        "今天的天气很好。",
        "银行",
        "我在银行工作。",
      ];

      for (const text of cases) {
        const result = transliterateChinese(text);

        assert.equal(result.originalText, text);
        assert.ok(result.transliteratedText.trim().length > 0);

        console.log(`  ${result.originalText} → ${result.transliteratedText}`);
      }
    },
  },

  {
    name: "Japanese transliteration",
    run: async () => {
      const cases = [
        "こんにちは",
        "ありがとうございます",
        "今日はいい天気です。",
        "今日はChatGPTを使います。",
      ];

      for (const text of cases) {
        const result = await transliterateJapanese(text);

        assert.equal(result.originalText, text);
        assert.ok(result.transliteratedText.trim().length > 0);

        console.log(`  ${result.originalText} → ${result.transliteratedText}`);
      }
    },
  },

  {
    name: "Korean transliteration",
    run: () => {
      const cases = ["안녕하세요", "한국어", "대한민국", "감사합니다"];

      for (const text of cases) {
        const result = transliterateKorean(text);

        assert.equal(result.originalText, text);
        assert.ok(result.transliteratedText.trim().length > 0);

        console.log(`  ${result.originalText} → ${result.transliteratedText}`);
      }
    },
  },

  {
    name: "General transliteration",
    run: async () => {
      const cases = [
        { language: "TA", text: "வணக்கம்", label: "Tamil" },
        { language: "HI", text: "नमस्ते", label: "Hindi" },
        { language: "AR", text: "مرحبا", label: "Arabic" },
        { language: "KO", text: "안녕하세요", label: "Korean" },
      ] as const;

      for (const testCase of cases) {
        const result = await transliterate({
          language: testCase.language,
          text: testCase.text,
        });

        assert.equal(result.originalText, testCase.text);
        assert.ok(result.transliteratedText.trim().length > 0);

        console.log(`  ${testCase.label}: ${result.transliteratedText}`);
      }
    },
  },
];

// ============================================================
// 6. RATE LIMITER TESTS
// ============================================================

const rateLimiterTests: TestCase[] = [
  {
    name: "Rate limiter windows and concurrency",
    run: () => {
      let mockTime = 1_800_000_000_000;
      const originalDateNow = Date.now;

      Date.now = () => mockTime;

      try {
        const minuteUser = 920001;

        for (let index = 0; index < 5; index++) {
          const { result, release } = acquireRateLimit(minuteUser);

          assert.equal(result.allowed, true);
          release();
        }

        const minuteBlocked = acquireRateLimit(minuteUser);

        assert.equal(minuteBlocked.result.allowed, false);
        assert.equal(minuteBlocked.result.reason, "minute");

        const hourUser = 920002;

        for (let group = 0; group < 4; group++) {
          for (let request = 0; request < 5; request++) {
            const { result, release } = acquireRateLimit(hourUser);

            assert.equal(result.allowed, true);
            release();
          }

          mockTime += 61_000;
        }

        const hourBlocked = acquireRateLimit(hourUser);

        assert.equal(hourBlocked.result.allowed, false);
        assert.equal(hourBlocked.result.reason, "hour");

        const concurrentUser = 920003;

        const first = acquireRateLimit(concurrentUser);

        assert.equal(first.result.allowed, true);

        const second = acquireRateLimit(concurrentUser);

        assert.equal(second.result.allowed, false);
        assert.equal(second.result.reason, "concurrent");

        first.release();

        const third = acquireRateLimit(concurrentUser);

        assert.equal(third.result.allowed, true);

        third.release();

        const releaseUser = 920004;

        const request = acquireRateLimit(releaseUser);

        request.release();
        request.release();

        const next = acquireRateLimit(releaseUser);

        assert.equal(next.result.allowed, true);

        next.release();
      } finally {
        Date.now = originalDateNow;
      }
    },
  },
];

// ============================================================
// TEST SUITE REGISTRY
// ============================================================

const suites: Record<
  string,
  {
    name: string;
    description: string;
    requiresApiKey: boolean;
    run: () => Promise<TestSummary>;
  }
> = {
  validation: {
    name: "Validation",
    description: "Input checks, limits and language validation",
    requiresApiKey: false,
    run: runValidationTests,
  },

  reliability: {
    name: "API Reliability",
    description: "Retries, timeouts and fallback behaviour",
    requiresApiKey: false,
    run: runApiReliabilityTests,
  },

  translation: {
    name: "Translation",
    description: "Live DeepL translation and quality tests",
    requiresApiKey: true,
    run: async () => runTestList("TRANSLATION", translationTests),
  },

  wordBreakdown: {
    name: "Word Breakdown",
    description: "Tokenisation and individual word translations",
    requiresApiKey: true,
    run: async () => runTestList("WORD BREAKDOWN", wordBreakdownTests),
  },

  transliteration: {
    name: "Transliteration",
    description: "Chinese, Japanese, Korean and general",
    requiresApiKey: false,
    run: async () => runTestList("TRANSLITERATION", transliterationTests),
  },

  rateLimiter: {
    name: "Rate Limiter",
    description: "Request limits and concurrency",
    requiresApiKey: false,
    run: async () => runTestList("RATE LIMITER", rateLimiterTests),
  },
};

// ============================================================
// GENERIC SUITE RUNNER
// ============================================================

async function runTestList(
  title: string,
  tests: TestCase[],
): Promise<TestSummary> {
  printSection(`${title} TESTS`);

  const summary = createSummary();

  for (const test of tests) {
    await runTest(test, summary);
  }

  printSummary(title, summary);

  return summary;
}

async function runSuite(suiteKey: string): Promise<TestSummary> {
  const suite = suites[suiteKey];

  if (!suite) {
    throw new Error(`Unknown test suite: ${suiteKey}`);
  }

  if (suite.requiresApiKey && (isCiMode || !process.env.DEEPL_API_KEY)) {
    printSection(`${suite.name.toUpperCase()} TESTS`);

    printSkipped(
      isCiMode
        ? "Live API tests are excluded from CI."
        : "DEEPL_API_KEY is missing.",
    );

    return {
      passed: 0,
      failed: 0,
      skipped: 1,
    };
  }

  return suite.run();
}

async function runAllSuites(): Promise<TestSummary> {
  const overall = createSummary();

  for (const key of Object.keys(suites)) {
    const result = await runSuite(key);

    overall.passed += result.passed;
    overall.failed += result.failed;
    overall.skipped += result.skipped;
  }

  printSummary("COMPLETE TEST RUN", overall);

  return overall;
}

async function runCi(): Promise<void> {
  console.log("\nRunning Ekospeak automated tests in CI mode...\n");

  const summary = await runAllSuites();

  if (summary.failed > 0) {
    console.error(`\nCI failed: ${summary.failed} test(s) failed.`);
    process.exitCode = 1;
    return;
  }

  console.log("\nCI test run completed successfully.");
}

// ============================================================
// TERMINAL MENU
// ============================================================

function printMenu(): void {
  console.clear();

  console.log(`
==========================================================
                    EKOSPEAK TEST RUNNER
==========================================================

 Select a test suite:

  1. Run all tests

  2. Validation
     Input checks, limits and language validation

  3. API Reliability
     Retries, timeouts and fallback behaviour

  4. Translation
     Live DeepL translation and quality tests

  5. Word Breakdown
     Tokenisation and individual word translations

  6. Transliteration
     Chinese, Japanese, Korean and general

  7. Rate Limiter
     Request limits and concurrency

  8. Exit

==========================================================
`);
}

async function main(): Promise<void> {
  const terminal = createInterface({
    input,
    output,
  });

  try {
    let running = true;

    while (running) {
      printMenu();

      const choice = (await terminal.question("Enter your selection: ")).trim();

      let result: TestSummary | undefined;

      switch (choice) {
        case "1":
          result = await runAllSuites();
          break;

        case "2":
          result = await runSuite("validation");
          break;

        case "3":
          result = await runSuite("reliability");
          break;

        case "4":
          result = await runSuite("translation");
          break;

        case "5":
          result = await runSuite("wordBreakdown");
          break;

        case "6":
          result = await runSuite("transliteration");
          break;

        case "7":
          result = await runSuite("rateLimiter");
          break;

        case "8":
          console.log("\nExiting Ekospeak Test Runner.");
          running = false;
          break;

        default:
          console.log("\nInvalid selection. Please choose 1–8.");
      }

      if (running && result) {
        await terminal.question("\nPress Enter to return to the menu...");
      }
    }
  } finally {
    terminal.close();
  }
}

const runner = isCiMode ? runCi() : main();
runner.catch((error: unknown) => {
  console.error("\nTest runner encountered an unexpected error:", error);
  process.exitCode = 1;
});
