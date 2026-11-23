"use client";

import { cn } from "cn";
import type { InkTone } from "@/lib/profiles/types";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";

const TONES: InkTone[] = ["light", "dark", "any"];

export function ToneControl({
  value,
  onChange,
  disabled,
  label,
}: {
  value: InkTone;
  onChange: (v: InkTone) => void;
  disabled?: boolean;
  label: string;
}) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={label} className="inline-grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5">
      {TONES.map((tone) => (
        <button
          key={tone}
          type="button"
          role="radio"
          aria-checked={value === tone}
          disabled={disabled}
          title={t(`upload.toneHint.${tone}` as TranslationKey)}
          onClick={() => onChange(tone)}
          className={cn(
            "rounded-md px-2 py-1 text-xs leading-tight font-medium whitespace-nowrap transition-colors disabled:opacity-50",
            value === tone ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t(`upload.tone.${tone}` as TranslationKey)}
        </button>
      ))}
    </div>
  );
}

