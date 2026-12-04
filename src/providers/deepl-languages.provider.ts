
export interface DeepLLanguage {
  lang: string;
  name: string;
  usable_as_source: boolean;
  usable_as_target: boolean;
}

const DEEPL_API_URL = "https://api-free.deepl.com/v3/languages";
const REQUEST_TIMEOUT_MS = 15_000;

let cachedTargetLanguages: DeepLLanguage[] | null = null;
let cacheExpiry = 0;

export async function getSupportedTargetLanguages(): Promise<
  DeepLLanguage[]
> {
  if (cachedTargetLanguages && Date.now() < cacheExpiry) {
    return cachedTargetLanguages;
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

  const languages = (await response.json()) as DeepLLanguage[];

  cachedTargetLanguages = languages.filter(
    (language) => language.usable_as_target,
  );

  cacheExpiry = Date.now() + 24 * 60 * 60 * 1000;

  return cachedTargetLanguages;
}

export async function isSupportedTargetLanguage(
  languageCode: string,
): Promise<boolean> {
  const languages = await getSupportedTargetLanguages();

  return languages.some(
    (language) =>
      language.lang.toUpperCase() === languageCode.trim().toUpperCase(),
  );
}
