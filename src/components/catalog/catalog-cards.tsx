"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Check, ChevronRight, FolderPlus, FolderTree, Pencil, Plus, Search, Tag, Trash2, X } from "lucide-react";
import {
  createBrandAction,
  createCategoryAction,
  createSubcategoryAction,
  deleteBrandAction,
  deleteCategoryAction,
  renameBrandAction,
  renameCategoryAction,
  setCategoryTaxonomyAction,
} from "@/app/(dashboard)/katalog/actions";
import { TaxonomyField } from "./taxonomy-field";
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
  return (
    <nav aria-label="breadcrumb" className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground" data-testid="catalog-crumbs">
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

/** "+ Ekle" karti: tiklayinca icinde ad kutusu acilir. */
function AddCard({ label, placeholder, busy, onAdd, testId }: { label: string; placeholder: string; busy: boolean; onAdd: (name: string) => Promise<boolean>; testId: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  async function submit() {
    if (!v.trim()) return;
    if (await onAdd(v.trim())) {
      setV("");
      setOpen(false);
    }
  }
  return (
    <li>
      {open ? (
        <div className={cn(CARD, "h-full justify-center border-dashed hover:bg-card")} data-testid={testId}>
          <Input value={v} autoFocus maxLength={80} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => (e.key === "Enter" ? (e.preventDefault(), void submit()) : e.key === "Escape" && setOpen(false))} />
          <div className="flex gap-1">
            <Button size="sm" disabled={busy || !v.trim()} onClick={() => void submit()} data-testid={`${testId}-run`}>
              <Plus /> {label}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              <X />
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={cn(CARD, "h-full w-full items-center justify-center border-dashed text-muted-foreground hover:text-foreground")} data-testid={`${testId}-toggle`}>
          <Plus className="size-5" />
          <span className="text-sm font-medium">{label}</span>
        </button>
      )}
    </li>
  );
}

/** Baslik + yeniden adlandir / sil. */
function Heading({ name, sub, busy, onRename, onDelete }: { name: string; sub?: string; busy: boolean; onRename: (v: string) => Promise<boolean>; onDelete: () => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(name);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {editing ? (
        <span className="flex items-center gap-1">
          <Input className="h-9 w-72" value={v} autoFocus maxLength={80} onChange={(e) => setV(e.target.value)} onKeyDown={async (e) => (e.key === "Enter" ? (await onRename(v)) && setEditing(false) : e.key === "Escape" && setEditing(false))} />
          <Button size="icon-sm" variant="outline" aria-label={t("mlib.colors.save")} disabled={busy || !v.trim()} onClick={async () => (await onRename(v)) && setEditing(false)}>
            <Check />
          </Button>
          <Button size="icon-sm" variant="outline" aria-label={t("mlib.colors.cancel")} onClick={() => setEditing(false)}>
            <X />
          </Button>
        </span>
      ) : (
        <>
          <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
          {sub && <span className="text-sm text-muted-foreground">{sub}</span>}
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => (setV(name), setEditing(true))}>
              <Pencil /> {t("ctlg.rename")}
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={onDelete}>
              <Trash2 /> {t("ctlg.delete")}
            </Button>
          </div>
        </>
      )}
    </div>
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

// --- 1) Ana ekran: ana turler (Renkler ayri sayfa: /renkler) --------------------------------------

export type CategoryCardView = { id: string; name: string; brands: number; models: number; brandNames: string[]; subcategories: number };

export function CatalogHome({ categories }: { categories: CategoryCardView[] }) {
  const t = useT();
  const { pending, act, router } = useAct();
  return (
    <div className="space-y-5" data-testid="catalog-home">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">{t("ctlg.title")}</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">{t("ctlg.subtitle")}</p>
        </div>
        <Link href="/katalog/models" className="inline-flex h-8 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted" data-testid="catalog-all-models">
          {t("ctlg.allModels.title")}
        </Link>
        <Link href="/katalog/profil-olustur" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90" data-testid="catalog-compose">
          {t("ctlg.multi.title")}
        </Link>
      </div>
      <Link href="/katalog/etsy" className="group flex items-center gap-4 rounded-xl border border-orange-500/30 bg-orange-500/5 p-4 transition-colors hover:bg-orange-500/10" data-testid="catalog-etsy-tree-link">
        <FolderTree className="size-7 shrink-0 text-orange-600 dark:text-orange-400" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t("ctlg.etsyTree.title")}</p>
          <p className="text-sm text-muted-foreground">{t("ctlg.etsyTree.subtitle")}</p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </Link>
      <ul className={GRID}>
        {categories.map((c) => (
          <NavCard key={c.id} href={`/katalog?cat=${encodeURIComponent(c.id)}`} title={c.name} testId={`catalog-category-${c.name}`}>
            <span className="text-sm text-muted-foreground">{t("ctlg.subcategories.homeCounts", { subcategories: c.subcategories, models: c.models })}</span>
            {c.brandNames.length > 0 && <span className="mt-auto line-clamp-2 text-xs text-muted-foreground">{c.brandNames.join(" · ")}</span>}
          </NavCard>
        ))}
        <AddCard
          label={t("ctlg.cats.add")}
          placeholder={t("ctlg.cats.newPlaceholder")}
          busy={pending}
          testId="catalog-add-category"
          onAdd={(name) => act(createCategoryAction(name), t("ctlg.cats.added", { name }), (id) => router.push(`/katalog?cat=${encodeURIComponent(id)}`))}
        />
      </ul>
      {categories.length === 0 && <p className="text-sm text-muted-foreground">{t("ctlg.cats.empty")}</p>}
    </div>
  );
}

// --- 2) Ana tur: marka kartlari -------------------------------------------------------------------

export type BrandCardView = { id: string; name: string; models: number; modelNames: string[] };

export function CategoryView({ category, brands, subcategories }: { category: { id: string; name: string; taxonomyId: number | null }; brands: BrandCardView[]; subcategories: SubcategoryCard[] }) {
  const t = useT();
  const { pending, act, router } = useAct();
  const models = brands.reduce((a, b) => a + b.models, 0);
  function remove() {
    if (!window.confirm(t("ctlg.cats.confirmDelete", { name: category.name, brands: brands.length, models }))) return;
    void act(deleteCategoryAction(category.id), t("ctlg.cats.deleted", { name: category.name }), () => router.push("/katalog"));
  }
  return (
    <div className="space-y-5" data-testid="catalog-category">
      <Crumbs items={[{ label: t("ctlg.title"), href: "/katalog" }, { label: category.name }]} />
      <Heading name={category.name} sub={t("ctlg.cats.counts", { brands: brands.length, models })} busy={pending} onRename={(v) => act(renameCategoryAction(category.id, v))} onDelete={remove} />
      <div className="max-w-3xl rounded-lg border p-3" data-testid="category-taxonomy">
        <p className="text-sm font-medium">{t("ctlg.tax.typeDefault")}</p>
        <p className="mb-1.5 text-xs text-muted-foreground">{t("ctlg.tax.typeHint")}</p>
        <TaxonomyField value={category.taxonomyId} onChange={(id) => void act(setCategoryTaxonomyAction(category.id, id))} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("ctlg.subcategories.title")}</h2>
        <Link href={`/katalog/models?cat=${encodeURIComponent(category.id)}`} className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted">{t("ctlg.allModels.title")}</Link>
      </div>
      <ul className={GRID}>
        {subcategories.map((sub) => <NavCard key={sub.id} href={`/katalog?cat=${encodeURIComponent(category.id)}&sub=${encodeURIComponent(sub.id)}`} title={sub.name} testId={`subcategory-${sub.id}`}>
          <span className="text-sm text-muted-foreground">{t("ctlg.brands.counts", { models: sub.models })}</span>
          {sub.taxonomyId && <span className="text-xs text-muted-foreground">Etsy #{sub.taxonomyId}</span>}
        </NavCard>)}
        <NavCard href={`/katalog?cat=${encodeURIComponent(category.id)}&sub=unassigned`} title={t("ctlg.subcategories.unassigned")} testId="subcategory-unassigned">
          <span className="text-sm text-muted-foreground">{t("ctlg.brands.counts", { models: Math.max(0, models - subcategories.reduce((a, s) => a + s.models, 0)) })}</span>
        </NavCard>
        <AddCard label={t("ctlg.subcategories.add")} placeholder={t("ctlg.subcategories.name")} busy={pending} testId="catalog-add-subcategory" onAdd={(name) => act(createSubcategoryAction(category.id, name), undefined, (id) => router.push(`/katalog?cat=${encodeURIComponent(category.id)}&sub=${encodeURIComponent(id)}`))} />
      </ul>
      <details className="space-y-3 rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">{t("ctlg.subcategories.browseBrands")}</summary>
        <ul className={GRID}>
        {brands.map((b) => (
          <NavCard key={b.id} href={`/katalog?brand=${encodeURIComponent(b.id)}`} title={<span className="flex items-center gap-2"><Tag className="size-4 text-muted-foreground" />{b.name}</span>} testId={`brand-card-${b.name}`}>
            <span className="text-sm text-muted-foreground">{t("ctlg.brands.counts", { models: b.models })}</span>
            {b.modelNames.length > 0 && <span className="mt-auto line-clamp-2 text-xs text-muted-foreground">{b.modelNames.join(" · ")}</span>}
          </NavCard>
        ))}
        <AddCard
          label={t("ctlg.brands.add")}
          placeholder={t("ctlg.brands.newPlaceholder")}
          busy={pending}
          testId="catalog-add-brand"
          onAdd={(name) => act(createBrandAction(category.id, name), t("ctlg.brands.added", { name }))}
        />
      </ul>
      {brands.length === 0 && <p className="text-sm text-muted-foreground">{t("ctlg.brands.empty")}</p>}
      </details>
    </div>
  );
}

// --- 3) Marka: model kartlari ---------------------------------------------------------------------

export function BrandView({ brand, models, colors, mockupWarnings = {} }: { brand: { id: string; name: string; category: { id: string; name: string; taxonomyId: number | null } }; models: ModelCard[]; colors: SharedColorDTO[]; mockupWarnings?: Record<string, number> }) {
  const t = useT();
  const { pending, act, router } = useAct();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const query = q.trim().toLocaleLowerCase("tr");
  const shown = query ? models.filter((m) => `${m.style} ${m.name} ${m.kind} ${m.audience.join(" ")} ${m.sizes.join(" ")}`.toLocaleLowerCase("tr").includes(query)) : models;
  function remove() {
    if (!window.confirm(t("ctlg.brands.confirmDelete", { name: brand.name, models: models.length }))) return;
    void act(deleteBrandAction(brand.id), t("ctlg.brands.deleted", { name: brand.name }), () => router.push(`/katalog?cat=${encodeURIComponent(brand.category.id)}`));
  }
  const sizeRange = (s: string[]) => (s.length === 0 ? "" : s.length === 1 ? s[0] : `${s[0]}–${s[s.length - 1]}`);
  return (
    <div className="space-y-5" data-testid="catalog-brand">
      <Crumbs items={[{ label: t("ctlg.title"), href: "/katalog" }, { label: brand.category.name, href: `/katalog?cat=${encodeURIComponent(brand.category.id)}` }, { label: brand.name }]} />
      <Heading name={brand.name} sub={t("ctlg.brands.counts", { models: models.length })} busy={pending} onRename={(v) => act(renameBrandAction(brand.id, v))} onDelete={remove} />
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
            href={`/katalog?style=${encodeURIComponent(m.key)}`}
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
        <li>
          <button type="button" onClick={() => setAdding(true)} className={cn(CARD, "h-full w-full items-center justify-center border-dashed text-muted-foreground hover:text-foreground")} data-testid="catalog-add-model">
            <FolderPlus className="size-5" />
            <span className="text-sm font-medium">{t("ctlg.model.add")}</span>
          </button>
        </li>
      </ul>
      {models.length === 0 && <p className="text-sm text-muted-foreground">{t("ctlg.model.empty")}</p>}
      {adding && <ModelDialog key={brand.id} mode={{ kind: "create", brandId: brand.id, brandName: brand.name }} open onOpenChange={(o) => !o && setAdding(false)} colors={colors} categoryTaxonomyId={brand.category.taxonomyId} />}
    </div>
  );
}
