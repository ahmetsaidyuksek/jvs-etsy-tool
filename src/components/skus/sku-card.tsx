"use client";

import Link from "@/components/ui/navigation-link";
import { PREVIEW_PX } from "@/lib/profile-media/client";
import { useState } from "react";
import { ImageOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "cn";
import { useT } from "@/lib/i18n/client";
import type { InkTone } from "@/lib/profiles/types";
import type { SkuCardDTO } from "@/lib/sections/types";
import type { TranslationKey } from "@/lib/i18n/types";
import { INK_TONE_HINTS, INK_TONE_LABELS } from "@/lib/uploads/naming";

export const INK_TONE_OPTIONS: { value: InkTone; label: string; hint: string }[] = (["light", "dark", "any"] as const).map((value) => ({
  value,
  label: INK_TONE_LABELS[value],
  hint: INK_TONE_HINTS[value],
}));

type Props = {
  sku: SkuCardDTO;
  showListingBadges?: boolean;
  /** Verilirse kart SKU sayfasına bağlanır */
  href?: string;
  /** Mockup sayfasında seçim kutusu göstermek için */
  selectable?: boolean;
  selected?: boolean;
  onSelectChange?: (selected: boolean) => void;
};

export function SkuCard({ sku, href, selectable = false, selected = false, onSelectChange, showListingBadges = true }: Props) {
  const t = useT();
  const hasFile = sku.designs.some((d) => d.files.some((f) => f.status === "uploaded"));
  const [imgFailed, setImgFailed] = useState(false);
  const failed = sku.designs.reduce((n, d) => n + d.files.filter((f) => f.status === "failed").length, 0);
  const pending = sku.designs.reduce((n, d) => n + d.files.filter((f) => f.status === "pending").length, 0);

  const title = (
    <span className="block truncate rounded-md px-1.5 py-0.5 font-mono text-sm font-medium">{sku.code}</span>
  );

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground",
        selected && "ring-2 ring-primary",
      )}
    >
      <div className="relative aspect-square bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]">
        {imgFailed || !hasFile ? (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-8" />
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- Drive küçük resmi kimlik doğrulamalı kendi rotamızdan gelir
          <img
            src={`/api/drive/thumbnail/sku/${sku.id}?size=${PREVIEW_PX}`}
            alt={sku.code}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="size-full object-contain"
          />
        )}
        {selectable && (
          <label className="absolute left-2 top-2 z-10 flex cursor-pointer rounded-md bg-background/90 p-1.5 shadow-sm">
            <Checkbox
              checked={selected}
              onCheckedChange={(v) => onSelectChange?.(v === true)}
              aria-label={t("skus.card.selectAria", { code: sku.code })}
            />
          </label>
        )}
        {sku.status === "draft" && (
          <Badge variant="secondary" className="absolute right-2 top-2">
            {t("skus.card.draft")}
          </Badge>
        )}
        {href && <Link href={href} aria-label={t("skus.card.detailAria", { code: sku.code })} className="absolute inset-0" />}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="min-w-0">
          {href ? (
            <Link href={href} className="block hover:underline">
              {title}
            </Link>
          ) : (
            title
          )}
          <p className="px-1.5 text-xs text-muted-foreground">{t("skus.card.designCount", { count: sku.designCount })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1 px-1.5">
          <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-normal" title={t(`upload.toneHint.${sku.inkTone}` as TranslationKey)}>
            {sku.designs.length > 1 && sku.inkTone === "any" && new Set(sku.designs.map((d) => d.inkTone)).size > 1
              ? t("skus.card.mixed")
              : t(`upload.tone.${sku.inkTone}` as TranslationKey)}
          </Badge>
          {failed > 0 && (
            <Badge variant="destructive" className="h-4 px-1.5 text-[10px] font-normal">
              {t("skus.card.failed", { count: failed })}
            </Badge>
          )}
          {pending > 0 && (
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">
              {t("skus.card.pending", { count: pending })}
            </Badge>
          )}
        </div>

        {showListingBadges && sku.listedWith.length > 0 && (
          <div className="flex flex-wrap gap-1 px-1.5">
            {sku.listedWith.map((l) => (
              <Badge key={l.profileName} variant="outline" className="font-normal" title={t("skus.card.listedWith")}>
                {l.count > 1 ? `${l.profileName} ×${l.count}` : l.profileName}
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
