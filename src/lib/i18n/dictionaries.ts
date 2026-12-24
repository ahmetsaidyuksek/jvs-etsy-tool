import type { Locale } from "./config";
import { en } from "./dictionaries/en";
import { tr } from "./dictionaries/tr";
import type { Dictionary } from "./types";

export const DICTIONARIES: Record<Locale, Dictionary> = { en, tr };
