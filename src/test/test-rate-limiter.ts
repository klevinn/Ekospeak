import assert from "node:assert/strict";

import {
  acquireRateLimit,
  cleanupRateLimitEntries,
} from "../translation/rate-limiter.js";

interface TestCase {
  name: string;
  run: () => void;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

let mockTime = 1_000_000_000;

function withMockTime(run: () => void): void {
  const originalDateNow = Date.now;
  Date.now = () => mockTime;

  try {
    run();
  } finally {
    Date.now = originalDateNow;
  }
}

function advanceTime(milliseconds: number): void {
  mockTime += milliseconds;
}

function createUniqueUserId(index: number): number {
  return 800_000_000 + index;
}

const tests: TestCase[] = [
  {
    name: "Allows a request within the configured limits",
    run: () => {
      withMockTime(() => {
        const { result, release } = acquireRateLimit(createUniqueUserId(1));

        assert.equal(result.allowed, true);
        release();
      });
    },
  },
  {
    name: "Allows five requests within one minute",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(2);

        for (let index = 0; index < 5; index++) {
          const { result, release } = acquireRateLimit(userId);

          assert.equal(result.allowed, true);
          release();
        }
      });
    },
  },
  {
    name: "Blocks the sixth request within one minute",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(3);

        for (let index = 0; index < 5; index++) {
          const { release } = acquireRateLimit(userId);
          release();
        }

        const { result } = acquireRateLimit(userId);

        assert.equal(result.allowed, false);
        assert.equal(result.reason, "minute");
      });
    },
  },
  {
    name: "Returns the correct minute retry time",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(4);

        for (let index = 0; index < 5; index++) {
          const { release } = acquireRateLimit(userId);
          release();
        }

        advanceTime(10_000);

        const { result } = acquireRateLimit(userId);

        assert.equal(result.allowed, false);
        assert.equal(result.reason, "minute");
        assert.equal(result.retryAfterSeconds, 50);
      });
    },
  },
  {
    name: "Allows requests again after the minute window expires",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(5);

        for (let index = 0; index < 5; index++) {
          const { release } = acquireRateLimit(userId);
          release();
        }

        advanceTime(MINUTE_MS);

        const { result, release } = acquireRateLimit(userId);

        assert.equal(result.allowed, true);
        release();
      });
    },
  },
  {
    name: "Blocks the twenty-first request within one hour",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(6);

        for (let index = 0; index < 20; index++) {
          const { result, release } = acquireRateLimit(userId);

          assert.equal(result.allowed, true);
          release();

          // Keep requests outside the one-minute window.
          advanceTime(61_000);
        }

        const { result } = acquireRateLimit(userId);

        assert.equal(result.allowed, false);
        assert.equal(result.reason, "hour");
      });
    },
  },
  {
    name: "Returns the correct hour retry time",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(7);

        for (let index = 0; index < 20; index++) {
          const { release } = acquireRateLimit(userId);
          release();

          advanceTime(61_000);
        }

        const { result } = acquireRateLimit(userId);

        assert.equal(result.allowed, false);
        assert.equal(result.reason, "hour");
        assert.equal(result.retryAfterSeconds, 2_380);
      });
    },
  },
  {
    name: "Allows only one concurrent request per user",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(8);

        const first = acquireRateLimit(userId);
        const second = acquireRateLimit(userId);

        assert.equal(first.result.allowed, true);
        assert.equal(second.result.allowed, false);
        assert.equal(second.result.reason, "concurrent");

        first.release();
      });
    },
  },
  {
    name: "Allows another request after the active request is released",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(9);

        const first = acquireRateLimit(userId);
        first.release();

        const second = acquireRateLimit(userId);

        assert.equal(second.result.allowed, true);
        second.release();
      });
    },
  },
  {
    name: "Release is safe to call more than once",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(10);

        const first = acquireRateLimit(userId);

        first.release();
        first.release();

        const second = acquireRateLimit(userId);

        assert.equal(second.result.allowed, true);
        second.release();
      });
    },
  },
  {
    name: "Failed requests still consume rate-limit capacity",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(11);

        for (let index = 0; index < 5; index++) {
          const { release } = acquireRateLimit(userId);

          // Simulate an operation that failed after acquisition.
          release();
        }

        const { result } = acquireRateLimit(userId);

        assert.equal(result.allowed, false);
        assert.equal(result.reason, "minute");
      });
    },
  },
  {
    name: "Removes an idle user after one hour",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(12);

        const { release } = acquireRateLimit(userId);
        release();

        advanceTime(HOUR_MS);

        const removed = cleanupRateLimitEntries();

        assert.ok(
          removed >= 1,
          "Expected at least one idle user entry to be removed.",
        );

        const next = acquireRateLimit(userId);

        assert.equal(next.result.allowed, true);
        next.release();
      });
    },
  },

  {
    name: "Does not remove a user with an active request",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(13);

        const active = acquireRateLimit(userId);

        try {
          advanceTime(HOUR_MS);

          cleanupRateLimitEntries();

          // The active request must still occupy the user's
          // concurrent-request slot after cleanup.
          const second = acquireRateLimit(userId);

          assert.equal(second.result.allowed, false);
          assert.equal(second.result.reason, "concurrent");
        } finally {
          active.release();
        }
      });
    },
  },
  {
    name: "Does not remove a recently active user",
    run: () => {
      withMockTime(() => {
        const userId = createUniqueUserId(14);

        const { release } = acquireRateLimit(userId);
        release();

        advanceTime(HOUR_MS - 1);

        const removed = cleanupRateLimitEntries();

        assert.equal(removed, 0);
      });
    },
  },
];

function runTests(): void {
  let passed = 0;
  let failed = 0;

  console.log("\n==============================================");
  console.log("          RATE LIMITER TESTS");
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
  console.log("RATE LIMITER TEST SUMMARY");
  console.log("==============================================");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log(`Total:  ${tests.length}`);

  if (failed > 0) {
    process.exitCode = 1;
    return;
  }

  console.log("\nAll rate limiter tests passed.");
}

runTests();
