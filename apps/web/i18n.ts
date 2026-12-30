import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.ts";
import it from "./locales/it.ts";

export type Language = "it" | "en";
export const defaultLanguage: Language = "it";
export const supportedLanguages: Language[] = ["it", "en"];

function storedLanguage(): Language {
  if (typeof localStorage === "undefined") return defaultLanguage;
  const stored = localStorage.getItem("language");
  return stored === "en" || stored === "it" ? stored : defaultLanguage;
}

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {
      it: { translation: it },
      en: { translation: en },
    },
    lng: storedLanguage(),
    fallbackLng: defaultLanguage,
    supportedLngs: supportedLanguages,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  i18n.on("languageChanged", (lng) => {
    if (typeof localStorage !== "undefined")
      localStorage.setItem("language", lng);
    if (typeof document !== "undefined") document.documentElement.lang = lng;
  });
  if (typeof document !== "undefined")
    document.documentElement.lang = i18n.resolvedLanguage ?? defaultLanguage;
}

export function setLanguage(language: Language) {
  return i18n.changeLanguage(language);
}

export function currentLanguage(): Language {
  return i18n.resolvedLanguage === "en" ? "en" : "it";
}

export default i18n;
