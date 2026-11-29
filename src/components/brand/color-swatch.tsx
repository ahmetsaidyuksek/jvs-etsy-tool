"use client";

import { resolveColorHex } from "@/lib/colors/guess";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Renk noktasi: kayitli renk kodu (hex) varsa o, yoksa addan tahmin; ikisi de yoksa hicbir sey cizmez. */
export function ColorSwatch({ name, hex, className }: { name: string; hex?: string | null; className?: string }) {
  const t = useT();
  const value = resolveColorHex(name, hex);
  if (!value) return null;
  return (
    <span
      aria-hidden
      title={`${t("brand.swatchTitle")} ${value}`}
      data-testid="color-swatch"
      className={cn("inline-block size-3.5 shrink-0 rounded-full border border-black/20 dark:border-white/30", className)}
      style={{ backgroundColor: value }}
    />
  );
}
