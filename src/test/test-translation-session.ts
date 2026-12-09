import assert from "node:assert/strict";

import {
  createTranslationSession,
  getTranslationSession,
} from "../translation/translation-session.js";

import type { TranslationRequest } from "../translation/types.js";

interface TestCase {
  name: string;
  run: () => void;
}

const DEFAULT_REQUEST: TranslationRequest = {
  text: "Hello, how are you?",
  targetLanguage: "ES",
};

const SESSION_DURATION_MS = 30 * 60 * 1000;

function runTest(test: TestCase): void {
  try {
    test.run();
    console.log(`\x1b[32mPASS\x1b[0m ${test.name}`);
  } catch (error) {
    console.error(`\x1b[31mFAIL\x1b[0m ${test.name}`);
    console.error(error instanceof Error ? error.message : error);
    throw error;
  }
}

function runTranslationSessionTests(): void {
  console.log("\n==========================================================");
  console.log("          TRANSLATION SESSION SECURITY TESTS");
  console.log("==========================================================\n");

  const originalDateNow = Date.now;

  const tests: TestCase[] = [
    {
      name: "Creates a session with a valid UUID",
      run: () => {
        const sessionId = createTranslationSession(DEFAULT_REQUEST, 100001);

        assert.match(
          sessionId,
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
        );
      },
    },
    {
      name: "Retrieves a session for its owner",
      run: () => {
        const userId = 100002;
        const sessionId = createTranslationSession(DEFAULT_REQUEST, userId);

        const result = getTranslationSession(sessionId, userId);

        assert.deepEqual(result, DEFAULT_REQUEST);
      },
    },
    {
      name: "Rejects access from another user",
      run: () => {
        const sessionId = createTranslationSession(DEFAULT_REQUEST, 100003);

        const result = getTranslationSession(sessionId, 999999);

        assert.equal(result, null);
      },
    },
    {
      name: "Returns null for an unknown session",
      run: () => {
        const result = getTranslationSession(
          "00000000-0000-4000-8000-000000000000",
          100004,
        );

        assert.equal(result, null);
      },
    },
    {
      name: "Expires a session after 30 minutes",
      run: () => {
        let mockTime = originalDateNow();

        Date.now = () => mockTime;

        try {
          const userId = 100005;
          const sessionId = createTranslationSession(DEFAULT_REQUEST, userId);

          assert.deepEqual(
            getTranslationSession(sessionId, userId),
            DEFAULT_REQUEST,
          );

          mockTime += SESSION_DURATION_MS;

          assert.equal(getTranslationSession(sessionId, userId), null);
        } finally {
          Date.now = originalDateNow;
        }
      },
    },
    {
      name: "Does not expose the stored request to external mutation",
      run: () => {
        const userId = 100006;

        const originalRequest: TranslationRequest = {
          text: "Original text",
          targetLanguage: "ES",
        };

        const sessionId = createTranslationSession(originalRequest, userId);

        originalRequest.text = "Modified outside the session";

        const result = getTranslationSession(sessionId, userId);

        assert.equal(result?.text, "Original text");
      },
    },
    {
      name: "Does not expose the stored request through retrieved objects",
      run: () => {
        const userId = 100007;

        const sessionId = createTranslationSession(DEFAULT_REQUEST, userId);

        const firstResult = getTranslationSession(sessionId, userId);

        assert.ok(firstResult);

        firstResult.text = "Modified retrieved copy";

        const secondResult = getTranslationSession(sessionId, userId);

        assert.equal(secondResult?.text, DEFAULT_REQUEST.text);
      },
    },
    {
      name: "Evicts the oldest session when capacity is exceeded",
      run: () => {
        const userId = 100008;
        const sessionIds: string[] = [];

        for (let index = 0; index < 1001; index++) {
          sessionIds.push(createTranslationSession(DEFAULT_REQUEST, userId));
        }

        assert.equal(
          getTranslationSession(sessionIds[0], userId),
          null,
          "The oldest session should have been evicted.",
        );

        assert.deepEqual(
          getTranslationSession(sessionIds[1000], userId),
          DEFAULT_REQUEST,
          "The newest session should remain available.",
        );
      },
    },
  ];

  let passed = 0;

  try {
    for (const test of tests) {
      runTest(test);
      passed++;
    }
  } finally {
    Date.now = originalDateNow;
  }

  console.log("\n==========================================================");
  console.log("TRANSLATION SESSION TEST SUMMARY");
  console.log("==========================================================");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${tests.length - passed}`);
  console.log(`Total:  ${tests.length}`);
  console.log("\nAll translation session tests passed.");
}

try {
  runTranslationSessionTests();
} catch {
  process.exitCode = 1;
}
