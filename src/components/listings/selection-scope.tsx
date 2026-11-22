"use client";

import { useEffect } from "react";
import { syncSelectionScope } from "@/lib/listings/selection-store";

/** Filtre kapsami degisince paylasilan secimi sifirlar (gorunum/sayfa degisikligi secimi korur). */
export function SelectionScope({ scope }: { scope: string }) {
  useEffect(() => {
    syncSelectionScope(scope);
  }, [scope]);
  return null;
}
