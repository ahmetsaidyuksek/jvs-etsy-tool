"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/lib/i18n/client";
import { LISTING_ORIGINS, LISTING_STATES } from "@/lib/listing-types";
import {
  READY_FILTER_VALUES,
  SYNC_FILTER_VALUES,
  buildListingsHref,
  hasActiveFilters,
  type ListingsFilters as Filters,
  type ListingsView,
} from "@/lib/listings/filters";
import { confirmDiscardUnsaved } from "./unsaved-guard";

const ALL = "all";
const SEARCH_DEBOUNCE_MS = 300;

type Option = { id: string; name: string };

type FilterSelectProps = {
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: string }[];
  label: string;
  className?: string;
};

function FilterSelect({ value, onChange, items, label, className }: FilterSelectProps) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(String(v))} items={items}>
      <SelectTrigger aria-label={label} className={className ?? "w-full"}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {items.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Liste ve tablo gorunumlerinin ortak filtre cubugu. Degisiklik URL'e yazilir; gorunum korunur. */
export function ListingsFilters({
  filters,
  view,
  sections,
  profiles,
}: {
  filters: Filters;
  view: ListingsView;
  sections: Option[];
  profiles: Option[];
}) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState(filters.q);

  // URL'den gelen arama degisirse (geri/ileri, filtre temizle) kutuyu esitle
  const [prevQ, setPrevQ] = useState(filters.q);
  if (filters.q !== prevQ) {
    setPrevQ(filters.q);
    setQ(filters.q);
  }

  function go(next: Partial<Filters>): boolean {
    if (!confirmDiscardUnsaved(t)) return false;
    router.replace(buildListingsHref({ ...filters, ...next }, { view }));
    return true;
  }

  // Arama kutusu: yazma durduktan sonra URL'i gunceller (sayfa 1'e doner)
  useEffect(() => {
    if (q.trim() === filters.q.trim()) return;
    const timer = setTimeout(() => {
      if (!go({ q: q.trim() })) setQ(filters.q);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // Yalnizca arama metni degistiginde zamanlayici kurulur
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const allLabel = (prefixKey: "state" | "sync" | "origin" | "section" | "profile" | "ready" | "ads" | "etsy") =>
    `${t(`listings.filters.${prefixKey}`)}: ${t("listings.filters.all")}`;

  const stateItems = [
    { value: ALL, label: allLabel("state") },
    ...LISTING_STATES.map((s) => ({ value: s, label: t(`listings.state.${s}`) })),
  ];
  const syncItems = [
    { value: ALL, label: allLabel("sync") },
    ...SYNC_FILTER_VALUES.map((s) => ({ value: s, label: t(`listings.sync.${s}`) })),
  ];
  const originItems = [
    { value: ALL, label: allLabel("origin") },
    ...LISTING_ORIGINS.map((o) => ({ value: o, label: `${t("listings.filters.origin")}: ${t(`listings.origin.${o}`)}` })),
  ];
  const sectionItems = [{ value: ALL, label: allLabel("section") }, ...sections.map((s) => ({ value: s.id, label: s.name }))];
  const profileItems = [{ value: ALL, label: allLabel("profile") }, ...profiles.map((p) => ({ value: p.id, label: p.name }))];
  const readyItems = [
    { value: ALL, label: allLabel("ready") },
    ...READY_FILTER_VALUES.map((r) => ({ value: r, label: t(`listings.filters.readyOption.${r}`) })),
  ];
  const adsItems = [
    { value: ALL, label: allLabel("ads") },
    { value: "on", label: `${t("listings.filters.ads")}: ${t("listings.filters.adsOn")}` },
    { value: "off", label: `${t("listings.filters.ads")}: ${t("listings.filters.adsOff")}` },
  ];
  const missingItems = [
    { value: ALL, label: allLabel("etsy") },
    { value: "1", label: t("listings.filters.missing") },
  ];

  const active = hasActiveFilters(filters);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-56 flex-1 basis-64">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label={t("listings.filters.search")}
          className="pl-8"
          placeholder={t("listings.filters.searchPlaceholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {filters.ids && filters.ids.length > 0 && (
        <span className="inline-flex h-8 items-center gap-1 rounded-lg border bg-muted/50 pl-2.5 pr-1 text-sm" data-testid="ids-chip">
          {t("listings.filters.idsChip", { count: filters.ids.length })}
          <Button variant="ghost" size="icon-xs" aria-label={t("listings.filters.idsClear")} onClick={() => go({ ids: undefined })}>
            <X />
          </Button>
        </span>
      )}
      <FilterSelect
        label={t("listings.filters.syncAria")}
        className="w-40"
        value={filters.sync ?? ALL}
        items={syncItems}
        onChange={(v) => go({ sync: v === ALL ? undefined : (v as Filters["sync"]) })}
      />
      <FilterSelect
        label={t("listings.filters.stateAria")}
        className="w-40"
        value={filters.state ?? ALL}
        items={stateItems}
        onChange={(v) => go({ state: v === ALL ? undefined : (v as Filters["state"]) })}
      />
      <FilterSelect
        label={t("listings.filters.originAria")}
        className="w-48"
        value={filters.origin ?? ALL}
        items={originItems}
        onChange={(v) => go({ origin: v === ALL ? undefined : (v as Filters["origin"]) })}
      />
      <FilterSelect
        label={t("listings.filters.sectionAria")}
        className="w-44"
        value={filters.section ?? ALL}
        items={sectionItems}
        onChange={(v) => go({ section: v === ALL ? undefined : v })}
      />
      <FilterSelect
        label={t("listings.filters.profileAria")}
        className="w-44"
        value={filters.profile ?? ALL}
        items={profileItems}
        onChange={(v) => go({ profile: v === ALL ? undefined : v })}
      />
      <FilterSelect
        label={t("listings.filters.readyAria")}
        className="w-44"
        value={filters.ready ?? ALL}
        items={readyItems}
        onChange={(v) => go({ ready: v === ALL ? undefined : (v as Filters["ready"]) })}
      />
      <FilterSelect
        label={t("listings.filters.adsAria")}
        className="w-36"
        value={filters.ads ?? ALL}
        items={adsItems}
        onChange={(v) => go({ ads: v === ALL ? undefined : (v as Filters["ads"]) })}
      />
      <FilterSelect
        label={t("listings.filters.missingAria")}
        className="w-36"
        value={filters.missing ? "1" : ALL}
        items={missingItems}
        onChange={(v) => go({ missing: v === "1" ? true : undefined })}
      />
      {active && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setQ("");
            go({ q: "", state: undefined, sync: undefined, origin: undefined, ads: undefined, missing: undefined, ready: undefined, section: undefined, profile: undefined, ids: undefined });
          }}
        >
          <X /> {t("listings.filters.clear")}
        </Button>
      )}
    </div>
  );
}
