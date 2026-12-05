interface UserRateLimit {
  timestamps: number[];
  activeRequests: number;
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

const userLimits = new Map<number, UserRateLimit>();

export function acquireRateLimit(userId: number): {
  result: RateLimitResult;
  release: () => void;
} {
  const now = Date.now();

  let userLimit = userLimits.get(userId);

  if (!userLimit) {
    userLimit = {
      timestamps: [],
      activeRequests: 0,
    };

    userLimits.set(userId, userLimit);
  }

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
    },
  };
}
