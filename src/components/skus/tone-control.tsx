"use client";

import { cn } from "cn";
import type { InkTone } from "@/lib/profiles/types";
import { INK_TONE_HINTS, INK_TONE_LABELS } from "@/lib/uploads/naming";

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
  return (
    <div role="radiogroup" aria-label={label} className="inline-grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5">
      {TONES.map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={value === t}
          disabled={disabled}
          title={INK_TONE_HINTS[t]}
          onClick={() => onChange(t)}
          className={cn(
            "rounded-md px-2 py-1 text-xs leading-tight font-medium whitespace-nowrap transition-colors disabled:opacity-50",
            value === t ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {INK_TONE_LABELS[t]}
        </button>
      ))}
    </div>
  );
}

