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
  // Validate the request structure before accessing its properties.
  if (typeof request !== "object" || request === null) {
    throw new TranslationError("INVALID_INPUT", "Invalid translation request.");
  }

  if (typeof request.text !== "string") {
    throw new TranslationError(
      "INVALID_INPUT",
      "Translation text must be a string.",
    );
  }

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

  if (typeof request.targetLanguage !== "string") {
    throw new TranslationError(
      "INVALID_INPUT",
      "Target language must be a string.",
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
    if (typeof request.sourceLanguage !== "string") {
      throw new TranslationError(
        "INVALID_INPUT",
        "Source language must be a string.",
      );
    }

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
    if (typeof request.context !== "string") {
      throw new TranslationError("INVALID_INPUT", "Context must be a string.");
    }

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
