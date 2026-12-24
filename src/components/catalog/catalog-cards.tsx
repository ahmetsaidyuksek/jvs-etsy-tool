"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ChevronRight, FolderPlus, Search, Trash2 } from "lucide-react";
import {
  deleteCategoryAction,
} from "@/app/(dashboard)/catalog/actions";
import { useTaxonomyPath } from "./taxonomy-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SubcategoryCard } from "@/lib/brand-catalog/subcategories";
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

function NavCard({ href, title, children, testId }: { href: string; title: ReactNode; children?: ReactNode; testId?: string }) {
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

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  /** Islemi calistirir; basariysa true. */
  const act = <T,>(p: Promise<{ ok: true; data: T } | { ok: false; error: string }>, ok?: string, after?: (d: T) => void) =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        const r = await p;
        if (!r.ok) {
          toast.error(r.error);
          return resolve(false);
        }
        if (ok) toast.success(ok);
        after?.(r.data);
        router.refresh();
        resolve(true);
      }),
    );
  return { pending, act, router };
}

const GRID = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";

// --- 1) Ana ekran: ana turler (Renkler ayri sayfa: /colors) --------------------------------------

export type CategoryCardView = { id: string; name: string; brands: number; models: number; brandNames: string[]; subcategories: number };

export function CatalogHome({ categories }: { categories: CategoryCardView[] }) {
  const t = useT();
  return (
    <div className="space-y-5" data-testid="catalog-home">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">{t("ctlg.title")}</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">{t("ctlg.etsySelect.hint")}</p>
        </div>
        <Link href="/catalog/models" className="inline-flex h-8 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted" data-testid="catalog-all-models">
          {t("ctlg.allModels.title")}
        </Link>
        <Link href="/catalog/create-profile" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90" data-testid="catalog-compose">
          {t("ctlg.multi.title")}
        </Link>
      </div>

      <ul className={GRID}>
        {categories.map((c) => (
          <NavCard key={c.id} href={`/catalog?cat=${encodeURIComponent(c.id)}`} title={c.name} testId={`catalog-category-${c.name}`}>
            <span className="text-sm text-muted-foreground">{t("ctlg.subcategories.homeCounts", { subcategories: c.subcategories, models: c.models })}</span>
            {c.brandNames.length > 0 && <span className="mt-auto line-clamp-2 text-xs text-muted-foreground">{c.brandNames.join(" · ")}</span>}
          </NavCard>
        ))}
        <NavCard href="/catalog/categories" title={t("ctlg.etsySelect.mainTitle")} testId="catalog-add-category">
          <span className="text-sm text-muted-foreground">{t("ctlg.etsySelect.hint")}</span>
        </NavCard>
      </ul>
      {categories.length === 0 && <p className="text-sm text-muted-foreground">{t("ctlg.etsySelect.empty")}</p>}
    </div>
  );
}

// --- 2) Ana tur: marka kartlari -------------------------------------------------------------------

export type BrandCardView = { id: string; name: string; models: number; modelNames: string[] };

export function CategoryView({ category, brands, subcategories }: { category: { id: string; name: string; taxonomyId: number | null }; brands: BrandCardView[]; subcategories: SubcategoryCard[] }) {
  const t = useT();
  const { pending, act, router } = useAct();
  const taxPath = useTaxonomyPath(category.taxonomyId);
  const models = brands.reduce((a, b) => a + b.models, 0);
  function remove() {
    if (!window.confirm(t("ctlg.cats.confirmDelete", { name: category.name, brands: brands.length, models }))) return;
    void act(deleteCategoryAction(category.id), t("ctlg.cats.deleted", { name: category.name }), () => router.push("/catalog"));
  }
  return (
    <div className="space-y-5" data-testid="catalog-category">
      <Crumbs items={[{ label: t("ctlg.title"), href: "/catalog" }, { label: category.name }]} />
      <div className="flex items-center gap-2"><h1 className="text-xl font-semibold">{category.name}</h1><span className="text-sm text-muted-foreground">{t("ctlg.subcategories.homeCounts", { subcategories: subcategories.length, models })}</span><Button className="ml-auto text-destructive" variant="ghost" disabled={pending} onClick={remove}><Trash2 />{t("ctlg.delete")}</Button></div>
      {taxPath && <p className="text-xs text-muted-foreground">{taxPath} · Etsy #{category.taxonomyId}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("ctlg.subcategories.title")}</h2>
        <Link href={`/catalog/models?cat=${encodeURIComponent(category.id)}`} className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted">{t("ctlg.allModels.title")}</Link>
      </div>
      <ul className={GRID}>
        {subcategories.map((sub) => <NavCard key={sub.id} href={`/catalog?cat=${encodeURIComponent(category.id)}&sub=${encodeURIComponent(sub.id)}`} title={sub.name} testId={`subcategory-${sub.id}`}>
          <span className="text-sm text-muted-foreground">{t("ctlg.brands.counts", { models: sub.models })}</span>
          {sub.taxonomyId && <span className="text-xs text-muted-foreground">Etsy #{sub.taxonomyId}</span>}
        </NavCard>)}

        {category.taxonomyId && <NavCard href={`/catalog/categories?cat=${encodeURIComponent(category.id)}`} title={t("ctlg.etsySelect.chooseSub")} testId="catalog-add-subcategory"><span className="text-sm text-muted-foreground">{t("ctlg.etsySelect.hint")}</span></NavCard>}
        {models > subcategories.reduce((a, s) => a + s.models, 0) && <NavCard href={`/catalog?cat=${encodeURIComponent(category.id)}&sub=unassigned`} title={t("ctlg.subcategories.unassigned")} testId="subcategory-unassigned" />}
      </ul>

    </div>
  );
}

// --- 3) Marka: model kartlari ---------------------------------------------------------------------

export function BrandView({ brand, models, colors, mockupWarnings = {}, subcategory }: { subcategory?: { id: string; name: string; taxonomyId: number | null }; brand: { id: string; name: string; category: { id: string; name: string; taxonomyId: number | null } }; models: ModelCard[]; colors: SharedColorDTO[]; mockupWarnings?: Record<string, number> }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const query = q.trim().toLocaleLowerCase("tr");
  const shown = query ? models.filter((m) => `${m.style} ${m.name} ${m.kind} ${m.audience.join(" ")} ${m.sizes.join(" ")}`.toLocaleLowerCase("tr").includes(query)) : models;

  const sizeRange = (s: string[]) => (s.length === 0 ? "" : s.length === 1 ? s[0] : `${s[0]}–${s[s.length - 1]}`);
  return (
    <div className="space-y-5" data-testid="catalog-brand">
      <Crumbs items={[{ label: t("ctlg.title"), href: "/catalog" }, { label: brand.category.name, href: `/catalog?cat=${encodeURIComponent(brand.category.id)}` }, { ...(subcategory ? { label: subcategory.name, href: `/catalog?cat=${encodeURIComponent(brand.category.id)}&sub=${encodeURIComponent(subcategory.id)}` } : { label: brand.name }) }, ...(subcategory ? [{ label: brand.name }] : [])]} />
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
