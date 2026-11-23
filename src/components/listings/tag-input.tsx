"use client";

import { useState, type KeyboardEvent, type ClipboardEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { Input } from "@/components/ui/input";
import { MAX_TAG_LENGTH } from "@/lib/listing-types";
import { charCount } from "@/lib/etsy/limits";

export type TagInputProps = {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** En fazla kac oge (etiket icin 13, malzeme icin 13) */
  max: number;
  /** Tekil ad, hata mesajinda kullanilir: "etiket" / "malzeme" */
  noun: string;
  maxLength?: number;
  /** Oge basina Etsy kurali: hata metni ya da null. Yeni ogeler reddedilir; mevcut gecersiz ogeler kirmizi gosterilir. */
  validate?: (item: string) => string | null;
  placeholder?: string;
  /** Formdan gelen dis hata (ornegin zod) */
  error?: string;
};

/**
 * Etiket / malzeme girisi. Enter veya virgul ile ekler, virgullu metin yapistirmayi destekler,
 * kucuk harfe cevirir, tekrarlari ve uzun ogeleri reddeder.
 */
export function TagInput({
  id,
  value,
  onChange,
  max,
  noun,
  maxLength = MAX_TAG_LENGTH,
  validate,
  placeholder,
  error,
}: TagInputProps) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  /** Verilen parcalari ekler. Reddedilen parca metinlerini dondurur. */
  function addParts(parts: string[]): string[] {
    const next = [...value];
    const rejected: string[] = [];
    const problems: string[] = [];
    for (const part of parts) {
      const tag = part.trim().toLowerCase();
      if (!tag) continue;
      if (charCount(tag) > maxLength) {
        rejected.push(part);
        problems.push(t("ptag.tooLong", { tag, max: maxLength }));
        continue;
      }
      const invalid = validate?.(tag) ?? null;
      if (invalid) {
        rejected.push(part);
        problems.push(invalid);
        continue;
      }
      if (next.includes(tag)) {
        rejected.push(part);
        problems.push(t("ptag.duplicate", { tag }));
        continue;
      }
      if (next.length >= max) {
        rejected.push(part);
        problems.push(t("ptag.limit", { max, noun }));
        continue;
      }
      next.push(tag);
    }
    if (next.length !== value.length) onChange(next);
    setLocalError(problems.length ? [...new Set(problems)].join(". ") : null);
    return rejected;
  }

  function commitDraft() {
    if (!draft.trim()) return;
    const rejected = addParts([draft]);
    setDraft(rejected.length ? draft : "");
  }

  function handleChange(text: string) {
    if (!text.includes(",")) {
      setDraft(text);
      return;
    }
    // Virgul girildiginde tamamlanmis parcalari ekle, sondaki parcayi girdi olarak birak
    const pieces = text.split(",");
    const remainder = pieces.pop() ?? "";
    const rejected = addParts(pieces);
    setDraft([...rejected, remainder].filter(Boolean).join(", "));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      commitDraft();
    } else if (e.key === "Backspace" && draft === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (!/[,\n]/.test(text)) return;
    e.preventDefault();
    const rejected = addParts(text.split(/[,\n]/));
    setDraft(rejected.join(", "));
  }

  function remove(tag: string) {
    onChange(value.filter((t) => t !== tag));
    setLocalError(null);
  }

  // Veritabanindan gelen ve kurala uymayan mevcut ogeler: kirmizi isaretle, duzeltilene kadar hata goster
  const invalidExisting = validate ? value.map((v) => ({ v, e: validate(v) })).filter((x) => x.e != null) : [];
  const shownError = error ?? localError ?? invalidExisting[0]?.e ?? null;
  const invalidSet = new Set(invalidExisting.map((x) => x.v));
  const atLimit = value.length >= max;

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((tag) => (
            <li
              key={tag}
              className={
                invalidSet.has(tag)
                  ? "inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 text-xs text-destructive ring-1 ring-destructive/50"
                  : "inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground"
              }
            >
              <span>{tag}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t("ptag.removeAria", { tag, noun })}
                onClick={() => remove(tag)}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Input
          id={id}
          value={draft}
          placeholder={atLimit ? t("ptag.placeholderMax", { max, noun }) : (placeholder ?? t("ptag.placeholder"))}
          disabled={atLimit}
          maxLength={maxLength}
          aria-invalid={shownError ? true : undefined}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={commitDraft}
        />
        {draft && (
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground" title={t("ptag.charCount")}>
            {charCount(draft.trim())}/{maxLength}
          </span>
        )}
        <span className={`shrink-0 text-xs tabular-nums ${value.length > max ? "text-destructive" : "text-muted-foreground"}`}>
          {value.length}/{max}
        </span>
      </div>
      {shownError && <p className="text-xs text-destructive">{shownError}</p>}
    </div>
  );
}
