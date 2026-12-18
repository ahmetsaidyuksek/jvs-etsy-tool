import "server-only";
import { DEFAULT_LOCALE } from "./config";
import { DEFAULT_T } from "./default-t";
import { en } from "./dictionaries/en";

export async function getLocale() {
  return DEFAULT_LOCALE;
}

export async function getT() {
  return { t: DEFAULT_T, locale: DEFAULT_LOCALE, dict: en };
}
