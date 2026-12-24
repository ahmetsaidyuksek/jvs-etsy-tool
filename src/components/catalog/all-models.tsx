"use client";

import { useState } from "react";
import Link from "@/components/ui/navigation-link";
import { ChevronRight, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale, useT } from "@/lib/i18n/client";
import { EMPTY_MODEL_FILTERS, MODEL_SORTS, filterModels, type ModelFilters, type ModelIndexRow, type ModelSort } from "@/lib/brand-catalog/model-index";
import { Crumbs } from "./catalog-cards";
import { AGE_GROUPS } from "@/lib/brand-catalog/types";

type Option = { value: string; label: string };
function Filter({ label, value, items, onChange }: { label: string; value: string; items: Option[]; onChange: (value: string) => void }) {
  return <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
    {label}
    <select className="h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground" value={value} onChange={(e) => onChange(e.target.value)}>
      {items.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
  </label>;
}
const PAGE_SIZE = 48;

export function AllModels({ rows, categoryFacets, initialCategory = "", initialSubcategory = "" }: { rows: ModelIndexRow[]; categoryFacets: { id: string; name: string; subcategories: { id: string; name: string; descendantIds?: string[] }[] }[]; initialCategory?: string; initialSubcategory?: string }) {
  const t = useT();
  const locale = useLocale();
  const [filters, setFilters] = useState<ModelFilters>({ ...EMPTY_MODEL_FILTERS, categoryId: initialCategory, subcategoryId: initialSubcategory });
  const [page, setPage] = useState(1);
  const update = <K extends keyof ModelFilters>(key: K, value: ModelFilters[K]) => {
    setFilters((f) => ({ ...f, [key]: value, ...(key === "categoryId" ? { subcategoryId: "", brandId: "", kind: "" } : key === "subcategoryId" ? { brandId: "", kind: "" } : key === "brandId" ? { kind: "" } : {}) }));
    setPage(1);
  };
  const options = (items: Option[]) => [...new Map(items.map((item) => [item.value, item])).values()].sort((a, b) => a.label.localeCompare(b.label, locale, { numeric: true }));
  const all = { value: "", label: t("ctlg.allModels.all") };
  const categoryRows = rows.filter((m) => !filters.categoryId || m.categoryId === filters.categoryId);
  const selectedFacet = categoryFacets.flatMap(c => c.subcategories).find(s => s.id === filters.subcategoryId);
  const subIds = selectedFacet?.descendantIds;
  const subRows = categoryRows.filter((m) => !filters.subcategoryId || (filters.subcategoryId === "unassigned" ? !m.subcategoryId : (subIds ? subIds.includes(m.subcategoryId ?? "") : m.subcategoryId === filters.subcategoryId)));
  const brandGroup = (name: string) => name.trim().toLocaleLowerCase("en");
  const selectedBrandIds = filters.brandId ? subRows.filter(m=>brandGroup(m.brand)===filters.brandId).map(m=>m.brandId) : undefined;
  const brandRows = subRows.filter(m=>!filters.brandId || selectedBrandIds?.includes(m.brandId));
  const categories = [all, ...options(categoryFacets.map((c) => ({ value: c.id, label: c.name })))];
  const subcategories = [all, { value: "unassigned", label: t("ctlg.subcategories.unassigned") }, ...options(categoryFacets.filter((c) => !filters.categoryId || c.id === filters.categoryId).flatMap((c) => c.subcategories.map((s) => ({ value: s.id, label: filters.categoryId ? s.name : c.name + " / " + s.name }))))];
  const brands = [all, ...options(subRows.map(m => ({ value: brandGroup(m.brand), label: brandGroup(m.brand) === "unbranded" ? t("ctlg.explorer.unbranded") : m.brand })))];
  const kinds = [all, ...options(brandRows.filter((m) => m.kind).map((m) => ({ value: m.kind, label: m.kind })))];
  const shown = filterModels(rows, { ...filters, subcategoryIds: subIds, brandIds: selectedBrandIds }, locale);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  return <div className="space-y-5" data-testid="all-models">
    <Crumbs items={[{ label: t("ctlg.title"), href: "/catalog" }, { label: t("ctlg.allModels.title") }]} />
    <div>
      <h1 className="text-xl font-semibold tracking-tight">{t("ctlg.allModels.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("ctlg.allModels.subtitle")}</p>
    </div>
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-9 pl-9" aria-label={t("ctlg.filters.search")} placeholder={t("ctlg.filters.search")} value={filters.query} onChange={(e) => update("query", e.target.value)} />
        </div>
        <Button variant="outline" onClick={() => { setFilters({ ...EMPTY_MODEL_FILTERS }); setPage(1); }}><SlidersHorizontal />{t("ctlg.allModels.reset")}</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-7">
        <Filter label={t("ctlg.allModels.category")} value={filters.categoryId} items={categories} onChange={(v) => update("categoryId", v)} />
        <Filter label={t("ctlg.subcategories.filter")} value={filters.subcategoryId} items={subcategories} onChange={(v) => update("subcategoryId", v)} />
        <Filter label={t("ctlg.allModels.brand")} value={filters.brandId} items={brands} onChange={(v) => update("brandId", v)} />
        <Filter label={t("ctlg.model.kind")} value={filters.kind} items={kinds} onChange={(v) => update("kind", v)} />
        <Filter label={t("ctlg.model.ageGroup")} value={filters.ageGroup} items={[all, ...AGE_GROUPS.map((g) => ({ value: g, label: t(`ctlg.age.${g}`) }))]} onChange={(v) => update("ageGroup", v)} />
        <Filter label={t("ctlg.allModels.taxonomy")} value={filters.taxonomy} items={[all, { value: "mapped", label: t("ctlg.allModels.mapped") }, { value: "unmapped", label: t("ctlg.allModels.unmapped") }]} onChange={(v) => update("taxonomy", v as ModelFilters["taxonomy"])} />
        <Filter label={t("ctlg.allModels.sort")} value={filters.sort} items={MODEL_SORTS.map((s) => ({ value: s, label: t(`ctlg.allModels.${s}`) }))} onChange={(v) => update("sort", v as ModelSort)} />
      </div>
    </div>
    <p className="text-sm text-muted-foreground" aria-live="polite">{t("ctlg.allModels.count", { shown: shown.length, total: rows.length })}</p>
    {visible.length ? <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {visible.map((m) => <li key={m.id}>
        <Link href={`/catalog?style=${encodeURIComponent(m.id)}`} className="group flex h-full min-h-32 flex-col gap-2 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-primary/50 hover:bg-muted/40" data-testid={`all-model-${m.id}`}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              {m.code && <p className="font-mono text-xs text-muted-foreground">{m.code}</p>}
              <p className="break-words font-semibold">{m.name}</p>
              <p className="mt-1 break-words text-xs text-muted-foreground">{[m.category, m.subcategory, m.brand].filter(Boolean).join(" · ")}</p>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:translate-x-0.5" />
          </div>
          {m.kind && <p className="text-xs text-muted-foreground">{m.kind}</p>}
          <div className="mt-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{t("ctlg.allModels.colorsCount", { count: m.colorCount })}</span>
            {m.taxonomyId !== null && <span className="rounded bg-muted px-1.5 py-0.5">Etsy #{m.taxonomyId}</span>}
          </div>
        </Link>
      </li>)}
    </ul> : <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t(rows.length ? "ctlg.allModels.noResults" : "ctlg.allModels.empty")}</p>}
    {pages > 1 && <div className="flex items-center justify-center gap-3">
      <Button variant="outline" disabled={current === 1} onClick={() => setPage(current - 1)}>{t("ctlg.allModels.prev")}</Button>
      <span className="text-sm tabular-nums text-muted-foreground">{current} / {pages}</span>
      <Button variant="outline" disabled={current >= pages} onClick={() => setPage(current + 1)}>{t("ctlg.allModels.next")}</Button>
    </div>}
  </div>;
}
