"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import type { InkTone } from "@/lib/profiles/types";
import type { SkuCardDTO } from "@/lib/sections/types";
import { SkuCard } from "./sku-card";

const FILTERS: { value: "all" | InkTone; key: TranslationKey }[] = [
  { value: "all", key: "skus.grid.filterAll" },
  { value: "light", key: "upload.tone.light" },
  { value: "dark", key: "upload.tone.dark" },
  { value: "any", key: "skus.grid.filterAny" },
];

/** Seçim modu: verilirse kartlarda seçim kutusu ve "Select all" / "Clear selection" gösterilir. */
export type SkuSelection = {
  selectedIds: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
};

export function SkuGrid({
  skus,
  selection,
  sectionId,
  showListingBadges = true,
}: {
  skus: SkuCardDTO[];
  selection?: SkuSelection;
  /** Verilirse kartlar SKU sayfasına (/bolumler/<bölüm>/sku/<sku>) bağlanır */
  sectionId?: string;
  showListingBadges?: boolean;
}) {
  const t = useT();
  const [tone, setTone] = useState<"all" | InkTone>("all");
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR");
    return skus.filter(
      (d) =>
        (tone === "all" || d.inkTone === tone) &&
        (!q || d.code.toLowerCase().includes(q)),
    );
  }, [skus, tone, query]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("skus.grid.searchPlaceholder")}
            className="pl-8"
            aria-label={t("skus.grid.searchAria")}
          />
        </div>
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setTone(f.value)}
              aria-pressed={tone === f.value}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                tone === f.value ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(f.key)}
            </button>
          ))}
        </div>
        <span className="text-sm text-muted-foreground tabular-nums">
          {shown.length === skus.length ? t("skus.grid.count", { total: skus.length }) : t("skus.grid.countOf", { shown: shown.length, total: skus.length })}
        </span>
        {selection && (
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <span className="text-sm tabular-nums">{t("skus.grid.selected", { count: selection.selectedIds.size })}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={shown.length === 0 || shown.every((d) => selection.selectedIds.has(d.id))}
              onClick={() => selection.onChange(new Set([...selection.selectedIds, ...shown.map((d) => d.id)]))}
            >
              {t("skus.grid.selectAll")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={selection.selectedIds.size === 0}
              onClick={() => selection.onChange(new Set())}
            >
              {t("skus.grid.clearSelection")}
            </Button>
          </div>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {t("skus.grid.noMatch")}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {shown.map((d) => (
            <SkuCard
              key={d.id}
              sku={d}
              showListingBadges={showListingBadges}
              href={sectionId ? `/bolumler/${sectionId}/sku/${d.id}` : undefined}
              selectable={!!selection}
              selected={selection?.selectedIds.has(d.id) ?? false}
              onSelectChange={
                selection
                  ? (on) => {
                      const next = new Set(selection.selectedIds);
                      if (on) next.add(d.id);
                      else next.delete(d.id);
                      selection.onChange(next);
                    }
                  : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
