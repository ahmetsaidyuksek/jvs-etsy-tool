"use client";

import { colorHexByName } from "@/lib/brand-catalog/catalog";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Katalogdaki tahmini renk noktasi; renk katalogda yoksa hicbir sey cizmez (hex veritabaninda saklanmaz). */
export function ColorSwatch({ name, styleKey, className }: { name: string; styleKey?: string | null; className?: string }) {
  const t = useT();
  const hex = colorHexByName(name, styleKey);
  if (!hex) return null;
  return (
    <span
      aria-hidden
      title={`${t("brand.swatchTitle")} ${hex}`}
      data-testid="color-swatch"
      className={cn("inline-block size-3.5 shrink-0 rounded-full border border-black/20 dark:border-white/30", className)}
      style={{ backgroundColor: hex }}
    />
  );
}
