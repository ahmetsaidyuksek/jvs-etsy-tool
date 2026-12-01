"use client";

import { useCallback } from "react";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { valueLabelKey } from "./placements";

/** Kayitli mockup degeri (tasarim yeri rolu, Male/Female) -> secili ekran dilindeki ad; taninmayan deger aynen doner. */
export function useValueLabel(): (v: string) => string {
  const t = useT();
  return useCallback(
    (v: string) => {
      const k = valueLabelKey(v);
      return k ? t(k as TranslationKey) : v;
    },
    [t],
  );
}
