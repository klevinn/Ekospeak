import type { TranslationRequest } from "./types.js";

import {
  isSupportedTargetLanguage,
  isSupportedSourceLanguage,
} from "../providers/deepl-languages.provider.js";

import { TranslationError } from "./errors.js";

const MAX_TEXT_LENGTH = 10_000;
const MAX_CONTEXT_LENGTH = 2_000;

export async function validateTranslationRequest(
  request: TranslationRequest,
): Promise<void> {
  if (!request.text.trim()) {
    throw new TranslationError(
      "INVALID_INPUT",
      "Please provide text to translate.",
    );
  }

  if (request.text.length > MAX_TEXT_LENGTH) {
    throw new TranslationError(
      "TEXT_TOO_LONG",
      `Text exceeds the ${MAX_TEXT_LENGTH} character limit.`,
    );
  }

  if (!request.targetLanguage.trim()) {
    throw new TranslationError(
      "INVALID_INPUT",
      "Please provide a target language.",
    );
  }

  const supportedTarget = await isSupportedTargetLanguage(
    request.targetLanguage,
  );

  if (!supportedTarget) {
    throw new TranslationError(
      "UNSUPPORTED_LANGUAGE",
      `The target language "${request.targetLanguage}" is not supported.`,
    );
  }

  if (request.sourceLanguage !== undefined) {
    if (!request.sourceLanguage.trim()) {
      throw new TranslationError(
        "INVALID_INPUT",
        "Source language cannot be empty.",
      );
    }

    const supportedSource = await isSupportedSourceLanguage(
      request.sourceLanguage,
    );

    if (!supportedSource) {
      throw new TranslationError(
        "UNSUPPORTED_LANGUAGE",
        `The source language "${request.sourceLanguage}" is not supported.`,
      );
    }
  }

  if (request.context !== undefined) {
    if (!request.context.trim()) {
      throw new TranslationError(
        "MISSING_CONTEXT",
        "Please provide context or omit the context option.",
      );
    }

    if (request.context.length > MAX_CONTEXT_LENGTH) {
      throw new TranslationError(
        "CONTEXT_TOO_LONG",
        `Context exceeds the ${MAX_CONTEXT_LENGTH} character limit.`,
      );
    }
  }
}
