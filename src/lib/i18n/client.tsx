"use client";

import { DEFAULT_LOCALE } from "./config";
import { DEFAULT_T } from "./default-t";

export function useT() {
  return DEFAULT_T;
}

export function useLocale() {
  return DEFAULT_LOCALE;
}
