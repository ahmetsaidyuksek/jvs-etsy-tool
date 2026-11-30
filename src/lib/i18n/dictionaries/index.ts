// Tum sozlukler (sunucu ve testler). Istemci bilesenleri bunu ICE AKTARMAZ (paket boyutu): bkz. ../client.tsx.
import { DEFAULT_LOCALE, type Locale } from "../config";
import type { Dictionary } from "../types";
import { de } from "./de";
import { en } from "./en";
import { tr } from "./tr";

export const DICTIONARIES: Record<Locale, Dictionary> = { tr, en, de };

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale] ?? DICTIONARIES[DEFAULT_LOCALE];
}
