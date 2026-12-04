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

function removeExpiredSessions(): void {
  const now = Date.now();

  for (const [id, session] of sessions) {
    if (now >= session.expiresAt) {
      sessions.delete(id);
    }
  }
}

export function createTranslationSession(
  request: TranslationRequest,
  userId: number,
): string {
  removeExpiredSessions();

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
