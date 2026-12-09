import assert from "node:assert/strict";

import {
  isValidLanguageCode,
  isValidSessionId,
  isTranslationTone,
  parseCallbackData,
} from "../translation/callback-validation.js";

import type { CallbackAction } from "../translation/callback-validation.js";

interface TestCase {
  name: string;
  run: () => void;
}

const VALID_SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";

const tests: TestCase[] = [
  {
    name: "Accepts a valid UUIDv4 session ID",
    run: () => {
      assert.equal(isValidSessionId(VALID_SESSION_ID), true);
    },
  },
  {
    name: "Rejects an undefined session ID",
    run: () => {
      assert.equal(isValidSessionId(undefined), false);
    },
  },
  {
    name: "Rejects a malformed session ID",
    run: () => {
      assert.equal(isValidSessionId("not-a-uuid"), false);
    },
  },
  {
    name: "Rejects a UUID with the wrong version",
    run: () => {
      assert.equal(
        isValidSessionId("550e8400-e29b-11d4-a716-446655440000"),
        false,
      );
    },
  },
  {
    name: "Accepts supported language-code formats",
    run: () => {
      assert.equal(isValidLanguageCode("ES"), true);
      assert.equal(isValidLanguageCode("EN"), true);
      assert.equal(isValidLanguageCode("ZH-Hans"), true);
    },
  },
  {
    name: "Rejects malformed language codes",
    run: () => {
      assert.equal(isValidLanguageCode(""), false);
      assert.equal(isValidLanguageCode("E"), false);
      assert.equal(isValidLanguageCode("ENGLISH"), false);
      assert.equal(isValidLanguageCode("EN_US"), false);
      assert.equal(isValidLanguageCode("EN!"), false);
    },
  },
  {
    name: "Accepts supported refinement tones",
    run: () => {
      for (const tone of ["formal", "casual", "friendly", "professional"]) {
        assert.equal(isTranslationTone(tone), true);
      }
    },
  },
  {
    name: "Rejects unsupported refinement tones",
    run: () => {
      assert.equal(isTranslationTone("angry"), false);
      assert.equal(isTranslationTone(""), false);
      assert.equal(isTranslationTone(undefined), false);
    },
  },
  {
    name: "Parses pronunciation settings",
    run: () => {
      assert.deepEqual(parseCallbackData("settings:pronunciation:on"), {
        type: "settings",
        enabled: true,
      });

      assert.deepEqual(parseCallbackData("settings:pronunciation:off"), {
        type: "settings",
        enabled: false,
      });
    },
  },
  {
    name: "Parses Word Breakdown callbacks",
    run: () => {
      assert.deepEqual(parseCallbackData(`wordbreakdown:${VALID_SESSION_ID}`), {
        type: "wordbreakdown",
        sessionId: VALID_SESSION_ID,
      });
    },
  },
  {
    name: "Parses refinement menu and custom callbacks",
    run: () => {
      assert.deepEqual(parseCallbackData(`refine:menu:${VALID_SESSION_ID}`), {
        type: "refine-menu",
        sessionId: VALID_SESSION_ID,
      });

      assert.deepEqual(parseCallbackData(`refine:custom:${VALID_SESSION_ID}`), {
        type: "refine-custom",
        sessionId: VALID_SESSION_ID,
      });
    },
  },
  {
    name: "Parses tone refinement callbacks",
    run: () => {
      const result = parseCallbackData(
        `refine:tone:formal:${VALID_SESSION_ID}`,
      );

      assert.deepEqual(result, {
        type: "refine-tone",
        tone: "formal",
        sessionId: VALID_SESSION_ID,
      });
    },
  },
  {
    name: "Rejects refinement callbacks with invalid session IDs",
    run: () => {
      assert.equal(parseCallbackData("wordbreakdown:invalid"), null);

      assert.equal(parseCallbackData("refine:menu:invalid"), null);

      assert.equal(parseCallbackData("refine:tone:formal:invalid"), null);
    },
  },
  {
    name: "Rejects unsupported tone callbacks",
    run: () => {
      assert.equal(
        parseCallbackData(`refine:tone:angry:${VALID_SESSION_ID}`),
        null,
      );
    },
  },
  {
    name: "Parses language selection callbacks",
    run: () => {
      assert.deepEqual(parseCallbackData("language:ES"), {
        type: "language",
        languageCode: "ES",
      });

      assert.deepEqual(parseCallbackData("language:ZH-Hans"), {
        type: "language",
        languageCode: "ZH-Hans",
      });
    },
  },
  {
    name: "Rejects malformed language selection callbacks",
    run: () => {
      assert.equal(parseCallbackData("language:"), null);
      assert.equal(parseCallbackData("language:EN_US"), null);
      assert.equal(parseCallbackData("language:EN!"), null);
    },
  },
  {
    name: "Parses valid pagination callbacks",
    run: () => {
      assert.deepEqual(parseCallbackData("languages:0"), {
        type: "languages-page",
        page: 0,
      });

      assert.deepEqual(parseCallbackData("languages:12"), {
        type: "languages-page",
        page: 12,
      });
    },
  },
  {
    name: "Rejects malformed pagination callbacks",
    run: () => {
      assert.equal(parseCallbackData("languages:-1"), null);
      assert.equal(parseCallbackData("languages:1.5"), null);
      assert.equal(parseCallbackData("languages:01"), null);
      assert.equal(parseCallbackData("languages:abc"), null);
      assert.equal(parseCallbackData("languages:9007199254740992"), null);
    },
  },
  {
    name: "Parses supported static callbacks",
    run: () => {
      const cases: Array<[string, CallbackAction]> = [
        ["language_menu", { type: "language-menu" }],
        ["show_help", { type: "show-help" }],
        ["close_menu", { type: "close-menu" }],
      ];

      for (const [input, expected] of cases) {
        assert.deepEqual(parseCallbackData(input), expected);
      }
    },
  },
  {
    name: "Rejects unknown and malformed callback data",
    run: () => {
      assert.equal(parseCallbackData("unknown"), null);
      assert.equal(parseCallbackData("close_menu:extra"), null);
      assert.equal(parseCallbackData("settings:pronunciation"), null);
      assert.equal(parseCallbackData("refine:unknown"), null);
      assert.equal(parseCallbackData(""), null);
    },
  },
];

function runTests(): void {
  let passed = 0;
  let failed = 0;

  console.log("\n==============================================");
  console.log("       CALLBACK VALIDATION TESTS");
  console.log("==============================================\n");

  for (const test of tests) {
    try {
      test.run();
      passed++;
      console.log(`\x1b[32mPASS\x1b[0m ${test.name}`);
    } catch (error) {
      failed++;
      console.error(`\x1b[31mFAIL\x1b[0m ${test.name}`);
      console.error(error instanceof Error ? error.message : error);
    }
  }

  console.log("\n==============================================");
  console.log("CALLBACK VALIDATION TEST SUMMARY");
  console.log("==============================================");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log(`Total:  ${tests.length}`);

  if (failed > 0) {
    process.exitCode = 1;
    return;
  }

  console.log("\nAll callback validation tests passed.");
}

runTests();
