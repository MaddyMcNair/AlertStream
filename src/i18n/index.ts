import { I18n } from "i18n-js";
import type { AppLanguage } from "../types/auth";
import { en } from "./locales/en";
import { ml } from "./locales/ml";

export type TranslationKey = keyof typeof en;

export const i18n = new I18n({ en, ml });
i18n.enableFallback = true;
i18n.defaultLocale = "en";

export function translate(language: AppLanguage, key: TranslationKey): string {
  i18n.locale = language;
  return i18n.t(key);
}

