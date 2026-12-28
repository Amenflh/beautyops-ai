import { FR } from "./fr";

export type Lang = "fr" | "en";
export const LANG_COOKIE = "beautyops_lang";
export const DEFAULT_LANG: Lang = "fr";

/** The server writes the language on <html lang>; the browser reads it once per page load. */
export const lang: Lang = typeof document !== "undefined" && document.documentElement.lang === "en" ? "en" : DEFAULT_LANG;
export const LOCALE = lang === "fr" ? "fr-FR" : "en-GB";

// The API reads the same cookie to answer in the same language.
if (typeof document !== "undefined" && !document.cookie.includes(`${LANG_COOKIE}=`)) saveLang(lang);

function saveLang(value: Lang) {
  document.cookie = `${LANG_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

/** Translates an English text. The English text is the key; {0}, {1}… are replaced by the values. */
export function t(text: string, ...values: unknown[]) {
  const template = lang === "fr" ? (FR[text] ?? text) : text;
  return values.length ? template.replace(/\{(\d)\}/g, (_, i: string) => String(values[Number(i)] ?? "")) : template;
}

export function switchLang(next: Lang) {
  saveLang(next);
  location.reload();
}
