export type Lang = "ru" | "uz" | "en";

let translations: Record<Lang, Record<string, any>> = { ru: {}, uz: {}, en: {} };
let currentLang: Lang = "ru";

export function setLang(lang: Lang) { currentLang = lang; }
export function getLang(): Lang { return currentLang; }

export function t(key: string, overrideLang?: Lang): string {
  const lang = overrideLang || currentLang;
  const keys = key.split(".");
  let val: any = translations[lang];
  for (const k of keys) {
    val = val?.[k];
    if (val === undefined) break;
  }
  if (typeof val === "string") return val;
  // Fallback to Russian
  if (lang !== "ru") {
    val = translations["ru"];
    for (const k of keys) {
      val = val?.[k];
      if (val === undefined) break;
    }
    if (typeof val === "string") return val;
  }
  return key;
}

export function loadTranslations(lang: Lang, data: Record<string, any>) {
  translations[lang] = data;
}

// Init: load all languages synchronously from imported JSONs
import ru from "./ru.json";
import uz from "./uz.json";
import en from "./en.json";
translations = { ru, uz, en };
