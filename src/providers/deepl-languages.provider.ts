
export interface DeepLLanguage {
  lang: string;
  name: string;
  usable_as_source: boolean;
  usable_as_target: boolean;
}

const DEEPL_API_URL = "https://api-free.deepl.com/v3/languages";
const REQUEST_TIMEOUT_MS = 15_000;

let cachedLanguages: DeepLLanguage[] | null = null;
let cacheExpiry = 0;

async function getSupportedLanguages(): Promise<DeepLLanguage[]> {
  // Language support does not change for every request, so share one
  // 24-hour cache between menu lookups and source/target validation.
  if (cachedLanguages && Date.now() < cacheExpiry) {
    return cachedLanguages;
  }

  const apiKey = process.env.DEEPL_API_KEY;

  if (!apiKey) {
    throw new Error("DEEPL_API_KEY is missing.");
  }

  const response = await fetch(
    `${DEEPL_API_URL}?resource=translate_text`,
    {
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Unable to retrieve supported languages (${response.status}).`,
    );
  }

  cachedLanguages = (await response.json()) as DeepLLanguage[];
  cacheExpiry = Date.now() + 24 * 60 * 60 * 1000;

  return cachedLanguages;
}

export async function getSupportedTargetLanguages(): Promise<
  DeepLLanguage[]
> {
  const languages = await getSupportedLanguages();

  return languages.filter((language) => language.usable_as_target);
}

export async function isSupportedTargetLanguage(
  languageCode: string,
): Promise<boolean> {
  const languages = await getSupportedLanguages();

  return languages.some(
    (language) =>
      language.usable_as_target &&
      language.lang.toUpperCase() === languageCode.trim().toUpperCase(),
  );
}

export async function isSupportedSourceLanguage(
  languageCode: string,
): Promise<boolean> {
  const languages = await getSupportedLanguages();

  return languages.some(
    (language) =>
      language.usable_as_source &&
      language.lang.toUpperCase() === languageCode.trim().toUpperCase(),
  );
}
