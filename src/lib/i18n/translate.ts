// Saf (sunucu/istemci ortak) ceviri mantigi: tip-guvenli noktali yol + {ad} yer tutucu.
import { tr } from "./dictionaries/tr";
import { en } from "./dictionaries/en";
import { de } from "./dictionaries/de";
import { DEFAULT_LOCALE, type Locale } from "./config";
import type { Dictionary, TranslationKey } from "./types";

export const DICTIONARIES: Record<Locale, Dictionary> = { tr, en, de };

export type TranslateVars = Record<string, string | number>;
export type TFunction = (key: TranslationKey, vars?: TranslateVars) => string;

/** "Merhaba {name}" + { name: "Ali" } -> "Merhaba Ali". Bilinmeyen yer tutucu oldugu gibi kalir. */
export function interpolate(template: string, vars?: TranslateVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in node) node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof node === "string" ? node : undefined;
}

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale] ?? DICTIONARIES[DEFAULT_LOCALE];
}

export function createT(dict: Dictionary): TFunction {
  return (key, vars) => interpolate(lookup(dict, key) ?? lookup(DICTIONARIES[DEFAULT_LOCALE], key) ?? key, vars);
}
