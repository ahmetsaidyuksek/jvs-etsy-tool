"use client";

import { ListTable } from "@/components/ui/list-table";
import { MAX_TAG_LENGTH } from "@/lib/listing-types";
import { charCount } from "@/lib/etsy/limits";

export type TagInputProps = {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** En fazla kac oge (etiket icin 13, malzeme icin 13) */
  max: number;
  /** Tekil ad (eski arayuz; tabloda kullanilmaz) */
  noun: string;
  maxLength?: number;
  /** Oge basina Etsy kurali: hata metni ya da null. Yeni ogeler reddedilir; mevcut gecersiz ogeler kirmizi gosterilir. */
  validate?: (item: string) => string | null;
  placeholder?: string;
  /** Formdan gelen dis hata (ornegin zod) */
  error?: string;
};

/**
 * Etiket / malzeme girisi: tablo (her etiket bir satir). Yeni etiket metin kutusuna yazilip Ekle / Enter ile tek tek eklenir;
 * kucuk harfe cevrilir, tekrarlar ve uzun ogeler reddedilir. Virgulle bolme yok.
 */
export function TagInput({ id, value, onChange, max, maxLength = MAX_TAG_LENGTH, validate, placeholder, error }: TagInputProps) {
  return (
    <ListTable
      id={id}
      value={value}
      onChange={onChange}
      max={max}
      maxLength={maxLength}
      placeholder={placeholder}
      normalize={(s) => s.trim().toLowerCase()}
      countChars={charCount}
      check={validate ? (v) => validate(v) : undefined}
      invalid={validate}
      extra={error ? <p className="text-xs text-destructive">{error}</p> : null}
    />
  );
}
