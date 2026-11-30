// Saf (sunucu/istemci ortak) ceviri mantigi: tip-guvenli noktali yol + {ad} yer tutucu.
// Sozluk ICERMEZ: istemci paketine yalnizca kullanilan dil girsin diye sozlukler cagiran taraftan verilir
// (sunucu: ./dictionaries/index, istemci: TR paket icinde, EN/DE sunucudan).
import type { Dictionary, TranslationKey } from "./types";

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

/** Ceviri fonksiyonu; anahtar sozlukte yoksa `fallback` (genelde Turkce), o da yoksa anahtarin kendisi. */
export function createT(dict: Dictionary, fallback?: Dictionary): TFunction {
  return (key, vars) => interpolate(lookup(dict, key) ?? (fallback ? lookup(fallback, key) : undefined) ?? key, vars);
}
