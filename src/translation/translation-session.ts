// to implement the different types of translation while utilising the UI
// helps telegram to remember the previous text

import { randomUUID } from "node:crypto";
import type { TranslationRequest } from "./types.js";

interface TranslationSession {
  request: TranslationRequest;
  userId: number;
  expiresAt: number;
}

const sessions = new Map<string, TranslationSession>();

const SESSION_DURATION_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 1000;

// Remove sessions that are no longer valid
function removeExpiredSessions(): void {
  const now = Date.now();

  for (const [id, session] of sessions) {
    if (now >= session.expiresAt) {
      sessions.delete(id);
    }
  }
}

// Store a translation request and return its unique session ID
export function createTranslationSession(
  request: TranslationRequest,
  userId: number,
): string {
  removeExpiredSessions();

  // Keep memory usage bounded
  if (sessions.size >= MAX_SESSIONS) {
    const oldestSessionId = sessions.keys().next().value;

    if (oldestSessionId) {
      sessions.delete(oldestSessionId);
    }
  }

  const sessionId = randomUUID();

  sessions.set(sessionId, {
    request: { ...request },
    userId,
    expiresAt: Date.now() + SESSION_DURATION_MS,
  });

  return sessionId;
}

// Retrieve a request if the session exists and belongs to the user
export function getTranslationSession(
  sessionId: string,
  userId: number,
): TranslationRequest | null {
  const session = sessions.get(sessionId);

  if (!session) {
    return null;
  }

  if (Date.now() >= session.expiresAt) {
    sessions.delete(sessionId);
    return null;
  }

  if (session.userId !== userId) {
    return null;
  }

  return { ...session.request };
}
