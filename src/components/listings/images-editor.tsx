"use client";

import { useState, type KeyboardEvent } from "react";
import { etsyImageSize } from "@/lib/etsy/image-url";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ALT_TEXT_MAX, IMAGES_MAX } from "@/lib/etsy/limits";
import { useT } from "@/lib/i18n/client";
import { newKey, type ImageRow } from "./form-values";

export const MAX_IMAGES = IMAGES_MAX;

const urlSchema = z.url();

export function ImagesEditor({
  rows,
  onChange,
  error,
}: {
  rows: ImageRow[];
  onChange: (next: ImageRow[]) => void;
  error?: string;
}) {
  const t = useT();
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  function add() {
    const trimmed = url.trim();
    if (rows.length >= MAX_IMAGES) {
      setUrlError(t("lf.images.max", { max: MAX_IMAGES }));
      return;
    }
    const parsed = urlSchema.safeParse(trimmed);
    if (!parsed.success) {
      setUrlError(t("lf.images.invalidUrl"));
      return;
    }
    if (rows.some((r) => r.url === trimmed)) {
      setUrlError(t("lf.images.duplicate"));
      return;
    }
    onChange([...rows, { key: newKey(), url: trimmed, altText: "" }]);
    setUrl("");
    setUrlError(null);
  }

  function move(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  function patch(key: string, altText: string) {
    onChange(rows.map((r) => (r.key === key ? { ...r, altText } : r)));
  }

  function onUrlKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label={t("lf.images.addressAria")}
          placeholder="https://…"
          value={url}
          inputMode="url"
          aria-invalid={urlError ? true : undefined}
          onChange={(e) => {
            setUrl(e.target.value);
            setUrlError(null);
          }}
          onKeyDown={onUrlKeyDown}
        />
        <Button type="button" variant="secondary" onClick={add} disabled={rows.length >= MAX_IMAGES} className="shrink-0">
          <Plus /> {t("lf.images.add")}
        </Button>
      </div>
      {urlError && <p className="text-xs text-destructive">{urlError}</p>}
      <p className="text-xs text-muted-foreground">
        {t("lf.images.count", { count: rows.length, max: MAX_IMAGES })}
      </p>

      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((row, index) => (
            <li
              key={row.key}
              className="flex flex-col gap-3 rounded-lg border p-2 sm:flex-row sm:items-center"
            >
              <div className="flex items-center gap-3">
                <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                {/* Harici (Etsy CDN vb.) gorseller icin next/image yerine duz img kullaniliyor */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={etsyImageSize(row.url, "170x135")} loading="lazy" decoding="async" alt={row.altText || t("lf.images.alt", { n: index + 1 })} className="size-16 shrink-0 rounded-md bg-muted object-cover" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  {index === 0 && <Badge variant="secondary">{t("header.cover")}</Badge>}
                  <p className="truncate text-xs text-muted-foreground" title={row.url}>
                    {row.url}
                  </p>
                </div>
                <Input
                  aria-label={t("lf.images.altAria", { n: index + 1 })}
                  placeholder={t("lf.images.altPlaceholder", { n: row.altText.length, max: ALT_TEXT_MAX })}
                  maxLength={ALT_TEXT_MAX}
                  value={row.altText}
                  onChange={(e) => patch(row.key, e.target.value)}
                />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label={t("lf.images.up")} disabled={index === 0} onClick={() => move(index, -1)}>
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("lf.images.down")}
                  disabled={index === rows.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("lf.images.remove")}
                  onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
