import { Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import { setLanguage, supportedLanguages } from "./i18n.ts";

export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === "en" ? "en" : "it";
  return (
    <fieldset className="languageSwitch" title={t("common.language")}>
      <legend className="sr-only">{t("common.language")}</legend>
      <Globe aria-hidden="true" />
      {supportedLanguages.map((code) => (
        <button
          key={code}
          type="button"
          className="languageOption"
          aria-pressed={language === code}
          onClick={() => void setLanguage(code)}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </fieldset>
  );
}
