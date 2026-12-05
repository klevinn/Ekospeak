/**
 * Splits text into independent word tokens.
 *
 * Intl.Segmenter handles languages that do not use spaces between words,
 * including Chinese and Japanese.
 *
 * Punctuation is retained by attaching it to the neighbouring word.
 * Whitespace is not translated.
 */
export function tokenizeWords(text: string, sourceLanguage?: string): string[] {
  const locale = sourceLanguage?.toLowerCase() || "und";

  const segmenter = new Intl.Segmenter(locale, {
    granularity: "word",
  });

  const words: string[] = [];
  let leadingPunctuation = "";

  for (const segment of segmenter.segment(text)) {
    if (segment.isWordLike) {
      words.push(leadingPunctuation + segment.segment);
      leadingPunctuation = "";
      continue;
    }

    if (/^\s+$/u.test(segment.segment)) {
      continue;
    }

    if (words.length > 0) {
      words[words.length - 1] += segment.segment;
    } else {
      leadingPunctuation += segment.segment;
    }
  }

  if (leadingPunctuation && words.length > 0) {
    words[0] = leadingPunctuation + words[0];
  }

  return words;
}
