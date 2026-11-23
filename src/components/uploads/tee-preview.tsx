"use client";

import { AlertTriangle } from "lucide-react";
import { cn } from "cn";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import type { InkTone } from "@/lib/profiles/types";

const TEE_PATH = "M30 12 L10 24 L18 42 L28 37 L28 88 L72 88 L72 37 L82 42 L90 24 L70 12 C66 20 34 20 30 12 Z";

const TILES = [
  { id: "dark", labelKey: "upload.tee.dark" as TranslationKey, color: "#1f1f1f", stroke: "rgba(255,255,255,0.18)", matches: (t: InkTone) => t === "light" },
  { id: "light", labelKey: "upload.tee.light" as TranslationKey, color: "#f2f2f2", stroke: "rgba(0,0,0,0.18)", matches: (t: InkTone) => t === "dark" },
] as const;

/**
 * Ön görselin koyu (#1f1f1f) ve açık (#f2f2f2) tişört üzerindeki küçük önizlemeleri. Seçili mürekkep tonuna uyan tile
 * vurgulanır (açık mürekkep = koyu tişört; koyu mürekkep = açık tişört; "Fark etmez" = ikisi de). Otomatik öneri seçilenden
 * farklıysa ince bir uyarı gösterilir.
 */
export function TeePreview({
  src,
  tone,
  suggested,
  className,
}: {
  src: string | null;
  tone: InkTone;
  /** Otomatik ton önerisi (varsa) */
  suggested?: InkTone | null;
  className?: string;
}) {
  const t = useT();
  const mismatch = suggested != null && suggested !== "any" && tone !== "any" && suggested !== tone;
  return (
    <div className={cn("space-y-1", className)} data-testid="tee-preview">
      <div className="flex gap-1.5">
        {TILES.map((tile) => {
          const active = tone === "any" || tile.matches(tone);
          return (
            <div
              key={tile.id}
              className={cn(
                "relative size-16 shrink-0 overflow-hidden rounded-lg border bg-muted/40",
                active ? "ring-2 ring-primary" : "opacity-70",
                tone === "any" && "ring-1 ring-primary/40",
              )}
              title={`${t(tile.labelKey)}${active ? ` ${t("upload.tee.activeSuffix")}` : ""}`}
              data-testid={`tee-${tile.id}`}
              data-active={active}
            >
              <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
                <path d={TEE_PATH} fill={tile.color} stroke={tile.stroke} strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
              {src && (
                // eslint-disable-next-line @next/next/no-img-element -- yerel nesne URL'si veya kimlik doğrulamalı küçük resim rotası
                <img src={src} alt="" className="absolute left-[32%] top-[26%] h-[40%] w-[36%] object-contain" />
              )}
            </div>
          );
        })}
      </div>
      {mismatch && (
        <p className="flex max-w-36 items-start gap-1 text-[11px] leading-tight text-amber-700 dark:text-amber-400" data-testid="tone-mismatch">
          <AlertTriangle className="mt-px size-3 shrink-0" />
          <span>{t("upload.tee.suggested", { tone: t(`upload.tone.${suggested}` as TranslationKey) })}</span>
        </p>
      )}
    </div>
  );
}
