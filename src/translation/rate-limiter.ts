interface UserRateLimit {
  timestamps: number[];
  activeRequests: number;
  lastActivityAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
  reason?: "concurrent" | "minute" | "hour";
}

const MAX_REQUESTS_PER_MINUTE = 5;
const MAX_REQUESTS_PER_HOUR = 20;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const CLEANUP_INTERVAL_OPERATIONS = 100;
const USER_IDLE_TIMEOUT_MS = HOUR_MS;

const userLimits = new Map<number, UserRateLimit>();

let operationsSinceCleanup = 0;

/**
 * Removes inactive user entries.
 *
 * Users with active requests are never removed.
 * The return value is the number of entries removed.
 */
export function cleanupRateLimitEntries(now = Date.now()): number {
  let removed = 0;

  for (const [userId, userLimit] of userLimits) {
    const isIdle = now - userLimit.lastActivityAt >= USER_IDLE_TIMEOUT_MS;

    if (isIdle && userLimit.activeRequests === 0) {
      userLimits.delete(userId);
      removed++;
    }
  }

  return removed;
}

function runPeriodicCleanup(now: number): void {
  operationsSinceCleanup++;

  if (operationsSinceCleanup < CLEANUP_INTERVAL_OPERATIONS) {
    return;
  }

  operationsSinceCleanup = 0;
  cleanupRateLimitEntries(now);
}

export function acquireRateLimit(userId: number): {
  result: RateLimitResult;
  release: () => void;
} {
  const now = Date.now();

  runPeriodicCleanup(now);

  let userLimit = userLimits.get(userId);

  if (!userLimit) {
    userLimit = {
      timestamps: [],
      activeRequests: 0,
      lastActivityAt: now,
    };

    userLimits.set(userId, userLimit);
  }

  userLimit.lastActivityAt = now;

  // Remove timestamps older than the longest tracking window.
  userLimit.timestamps = userLimit.timestamps.filter(
    (timestamp) => now - timestamp < HOUR_MS,
  );

  // Prevent simultaneous operations from the same user.
  if (userLimit.activeRequests >= 1) {
    return {
      result: {
        allowed: false,
        retryAfterSeconds: 2,
        reason: "concurrent",
      },
      release: () => {},
    };
  }

  const minuteRequests = userLimit.timestamps.filter(
    (timestamp) => now - timestamp < MINUTE_MS,
  );

  if (minuteRequests.length >= MAX_REQUESTS_PER_MINUTE) {
    const oldestRequest = minuteRequests[0];

    return {
      result: {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((oldestRequest + MINUTE_MS - now) / 1000),
        ),
        reason: "minute",
      },
      release: () => {},
    };
  }

  if (userLimit.timestamps.length >= MAX_REQUESTS_PER_HOUR) {
    const oldestRequest = userLimit.timestamps[0];

    return {
      result: {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((oldestRequest + HOUR_MS - now) / 1000),
        ),
        reason: "hour",
      },
      release: () => {},
    };
  }

  // Reserve the request before the operation starts.
  userLimit.timestamps.push(now);
  userLimit.activeRequests++;

  let released = false;

  return {
    result: {
      allowed: true,
    },

    release: () => {
      if (released) {
        return;
      }

      released = true;
      userLimit.activeRequests--;
      userLimit.lastActivityAt = Date.now();
    },
  };
}
