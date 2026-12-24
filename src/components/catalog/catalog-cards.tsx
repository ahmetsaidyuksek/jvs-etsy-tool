"use client";

import Link from "next/link";

import { useState, type ReactNode } from "react";

import { ChevronRight, Folder, FolderPlus, Search } from "lucide-react";
import { CategoryPickerCard } from "./etsy-catalog-tree";
import type { TaxonomyTreeNode } from "@/lib/etsy/taxonomy-tree";

import { Input } from "@/components/ui/input";

import type { ModelCard, Swatch } from "@/lib/brand-catalog/tree";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { ModelDialog } from "./model-dialog";

// --- Ortak parcalar ----------------------------------------------------------------------------

export type Crumb = { label: string; href?: string };

/** Ust yol: Katalog › Giyim › Comfort Colors (girip cikmak icin). */
export function Crumbs({ items }: { items: Crumb[] }) {
  const t = useT();
  return (
    <nav aria-label={t("header.breadcrumb")} className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground" data-testid="catalog-crumbs">
      {items.map((c, i) => (
        <span key={`${c.label}-${i}`} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="size-3.5" />}
          {c.href ? (
            <Link href={c.href} className="hover:text-foreground hover:underline">
              {c.label}
            </Link>
          ) : (
            <span className="font-medium text-foreground">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function SwatchRow({ swatches, total, size = "size-4" }: { swatches: Swatch[]; total: number; size?: string }) {
  if (total === 0) return null;
  return (
    <span className="flex items-center">
      <span className="flex -space-x-1">
        {swatches.map((s) => (
          <span key={s.name} title={s.name} className={cn("rounded-full border-2 border-card ring-1 ring-border", size)} style={{ background: s.hex ?? "#ccc" }} />
        ))}
      </span>
      {total > swatches.length && <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">+{total - swatches.length}</span>}
    </span>
  );
}

const CARD = "group flex min-h-32 flex-col gap-2 rounded-xl border bg-card p-4 text-left shadow-xs transition-colors hover:border-primary/50 hover:bg-muted/40";

export function NavCard({ href, title, children, testId }: { href: string; title: ReactNode; children?: ReactNode; testId?: string }) {
  return (
    <li>
      <Link href={href} className={cn(CARD, "h-full")} data-testid={testId}>
        <span className="flex items-start gap-2">
          <span className="min-w-0 flex-1 text-base font-semibold leading-tight">{title}</span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </span>
        {children}
      </Link>
    </li>
  );
}

export const GRID = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";

// --- 1) Ana ekran: ana turler (Renkler ayri sayfa: /colors) --------------------------------------

export type CategoryCardView = { id: string; name: string; taxonomyId: number | null; brands: number; models: number; brandNames: string[]; subcategories: number };

export function CatalogHome({ categories, taxonomy }: { categories: CategoryCardView[]; taxonomy: TaxonomyTreeNode[] }) {
  const t = useT();
  const [q,setQ] = useState("");
  const query = q.trim().toLocaleLowerCase();
  const shown = categories.filter(c => !query || [c.name,...c.brandNames].join(" ").toLocaleLowerCase().includes(query));
  return (
    <div className="space-y-5" data-testid="catalog-home">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">{t("ctlg.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("ctlg.explorer.categoryHint")}</p>
        </div>
        <Link href="/catalog/models" className="inline-flex h-8 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted" data-testid="catalog-all-models">{t("ctlg.allModels.title")}</Link>
        <Link href="/catalog/create-profile" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90" data-testid="catalog-compose">{t("ctlg.multi.title")}</Link>
      </div>
      <div className="relative w-full sm:w-80">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" value={q} onChange={e=>setQ(e.target.value)} placeholder={t("ctlg.explorer.searchCards")} aria-label={t("ctlg.explorer.searchCards")} />
      </div>
      <ul className={GRID}>
        {shown.map(c => (
          <NavCard key={c.id} href={`/catalog?cat=${encodeURIComponent(c.id)}`} title={<span className="flex items-center gap-2"><Folder className="size-4 shrink-0 text-muted-foreground" />{c.name}</span>} testId={`catalog-category-${c.name}`}>
            <span className="text-sm text-muted-foreground">{t("ctlg.subcategories.homeCounts", { subcategories: c.subcategories, models: c.models })}</span>
            {c.brandNames.length > 0 && <span className="mt-auto line-clamp-2 text-xs text-muted-foreground">{c.brandNames.map(b=>b.toLowerCase()==="unbranded"?t("ctlg.explorer.unbranded"):b).join(" · ")}</span>}
          </NavCard>
        ))}
        <CategoryPickerCard initialNodes={taxonomy} existing={categories} destination={null} />
      </ul>
      {query && !shown.length && <p className="text-sm text-muted-foreground">{t("ctlg.explorer.noCards")}</p>}
    </div>
  );
}

// --- 3) Marka: model kartlari ---------------------------------------------------------------------

export function BrandView({ brand, models, colors, mockupWarnings = {}, subcategory, categoryCrumbs }: { categoryCrumbs?: Crumb[]; subcategory?: { id: string; name: string; taxonomyId: number | null }; brand: { id: string; name: string; category: { id: string; name: string; taxonomyId: number | null } }; models: ModelCard[]; colors: SharedColorDTO[]; mockupWarnings?: Record<string, number> }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const query = q.trim().toLocaleLowerCase("tr");
  const shown = query ? models.filter((m) => `${m.style} ${m.name} ${m.kind} ${m.audience.join(" ")} ${m.sizes.join(" ")}`.toLocaleLowerCase("tr").includes(query)) : models;

  const sizeRange = (s: string[]) => (s.length === 0 ? "" : s.length === 1 ? s[0] : `${s[0]}–${s[s.length - 1]}`);
  return (
    <div className="space-y-5" data-testid="catalog-brand">
      <Crumbs items={[{ label: t("ctlg.title"), href: "/catalog" }, ...(categoryCrumbs ?? [{ label: brand.category.name, href: `/catalog?cat=${encodeURIComponent(brand.category.id)}` }, ...(subcategory ? [{ label: subcategory.name, href: `/catalog?cat=${encodeURIComponent(brand.category.id)}&sub=${encodeURIComponent(subcategory.id)}` }] : [])]), { label: brand.name }]} />
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold">{brand.name}</h1><span className="text-sm text-muted-foreground">{t("ctlg.brands.counts", { models: models.length })}</span></div>
      {models.length > 3 && (
        <div className="relative w-72 max-w-full">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-8 pl-8" value={q} placeholder={t("ctlg.filters.search")} aria-label={t("ctlg.filters.search")} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      <ul className={GRID}>
        {shown.map((m) => (
          <NavCard
            key={m.key}
            href={`/catalog?style=${encodeURIComponent(m.key)}`}
            testId={`model-card-${m.key}`}
            title={
              <span className="flex flex-col">
                {m.style && <span className="font-mono text-xs font-normal text-muted-foreground">{m.style}</span>}
                {m.name}
              </span>
            }
          >
            <span className="text-xs text-muted-foreground">{[m.kind, t(`ctlg.age.${m.ageGroup}`), m.audience.map((a) => t(`ctlg.gender.${a as "Male" | "Female"}`)).join(" / "), sizeRange(m.sizes)].filter(Boolean).join(" · ") || "—"}</span>
            <span className="mt-auto flex items-center gap-2">
              {m.colorCount > 0 ? <SwatchRow swatches={m.swatches} total={m.colorCount} /> : <span className="text-xs text-amber-600 dark:text-amber-400">{t("ctlg.noColors")}</span>}
              {(mockupWarnings[m.key] ?? 0) > 0 && (
                <span className="ml-auto rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-400" title={t("ctlg.mock.cardHint")} data-testid="model-card-warning">
                  ⚠ {t("ctlg.mock.cardBadge", { count: mockupWarnings[m.key] })}
                </span>
              )}
            </span>
          </NavCard>
        ))}
        {subcategory && <li>
          <button type="button" onClick={() => setAdding(true)} className={cn(CARD, "h-full w-full items-center justify-center border-dashed text-muted-foreground hover:text-foreground")} data-testid="catalog-add-model">
            <FolderPlus className="size-5" />
            <span className="text-sm font-medium">{t("ctlg.model.add")}</span>
          </button>
        </li>}
      </ul>
      {models.length === 0 && <p className="text-sm text-muted-foreground">{t("ctlg.model.empty")}</p>}
      {adding && subcategory && <ModelDialog key={brand.id} mode={{ kind: "create", brandId: brand.id, brandName: brand.name, catalogPlacement: { categoryId: brand.category.id, subcategoryId: subcategory.id } }} open onOpenChange={(o) => !o && setAdding(false)} colors={colors} categoryTaxonomyId={subcategory.taxonomyId ?? brand.category.taxonomyId} />}
    </div>
  );
}
