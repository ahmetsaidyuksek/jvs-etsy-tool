"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronRight, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { assignSubcategoryModelsAction, deleteSubcategoryAction, renameSubcategoryAction, setSubcategoryTaxonomyAction } from "@/app/(dashboard)/katalog/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { Crumbs, SwatchRow } from "./catalog-cards";
import { TaxonomyField } from "./taxonomy-field";
import { ModelDialog } from "./model-dialog";
import type { ModelCard } from "@/lib/brand-catalog/tree";
import type { SubcategoryCard } from "@/lib/brand-catalog/subcategories";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";

type Category = { id: string; name: string; taxonomyId: number | null };
export function SubcategoryView({ category, subcategory, brands, models, colors }: {
  category: Category;
  subcategory: SubcategoryCard | null;
  brands: { id: string; name: string }[];
  models: ModelCard[];
  colors: SharedColorDTO[];
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(subcategory?.name ?? "");
  const [renaming, setRenaming] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [brandId, setBrandId] = useState("");
  const id = subcategory?.id ?? null;
  const title = subcategory?.name ?? t("ctlg.subcategories.unassigned");
  const shown = models.filter((m) => (m.subcategoryId ?? null) === id);
  const available = models.filter((m) => (m.subcategoryId ?? null) !== id && [m.name, m.style, m.brand, m.subcategory ?? ""].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const categoryHref = `/katalog?cat=${encodeURIComponent(category.id)}`;
  const effectiveTax = subcategory?.taxonomyId ?? category.taxonomyId;
  function run<T>(request: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, done?: () => void) {
    start(async () => {
      try {
        const result = await request();
        if (!result.ok) { toast.error(result.error); return; }
        done?.();
        router.refresh();
      } catch { toast.error(t("brand.actions.failed")); }
    });
  }
  return <div className="space-y-5" data-testid="subcategory-view">
    <Crumbs items={[{ label: t("ctlg.title"), href: "/katalog" }, { label: category.name, href: categoryHref }, { label: title }]} />
    <div className="flex flex-wrap items-center gap-2">
      {renaming && subcategory ? <>
        <Input className="max-w-60" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label={t("ctlg.subcategories.name")} />
        <Button disabled={pending || !name.trim()} onClick={() => run(() => renameSubcategoryAction(subcategory.id, name), () => setRenaming(false))}>{t("ctlg.model.save")}</Button>
        <Button variant="ghost" onClick={() => setRenaming(false)}>{t("mlib.colors.cancel")}</Button>
      </> : <h1 className="text-xl font-semibold tracking-tight">{title}</h1>}
      <span className="text-sm text-muted-foreground">{t("ctlg.brands.counts", { models: shown.length })}</span>
      {subcategory && !renaming && <div className="ml-auto flex gap-1">
        <Button variant="ghost" size="sm" onClick={() => { setName(subcategory.name); setRenaming(true); }}>{t("ctlg.rename")}</Button>
        <Button variant="ghost" className="text-destructive" size="sm" disabled={pending} onClick={() => {
          if (window.confirm(t("ctlg.subcategories.confirmDelete", { name: subcategory.name }))) run(() => deleteSubcategoryAction(subcategory.id), () => router.push(categoryHref));
        }}>{t("ctlg.delete")}</Button>
      </div>}
    </div>
    {subcategory && <div className="max-w-3xl rounded-lg border p-3">
      <p className="text-sm font-medium">{t("ctlg.subcategories.taxonomy")}</p>
      <p className="mb-2 text-xs text-muted-foreground">{t("ctlg.subcategories.taxHint")}</p>
      <TaxonomyField value={subcategory.taxonomyId} fallback={category.taxonomyId} onChange={(v) => run(() => setSubcategoryTaxonomyAction(subcategory.id, v))} />
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        {t("ctlg.subcategories.brandOptional")}
        <select value={brandId} className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" onChange={(e) => setBrandId(e.target.value)}>
          <option value="">{t("ctlg.subcategories.unbranded")}</option>
          {brands.filter((b) => b.name !== "Unbranded").map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <Button onClick={() => setAdding(true)}><Plus />{t("ctlg.model.add")}</Button>
      <Button variant="outline" onClick={() => { setAssigning(!assigning); setSelected([]); setQuery(""); }}>{t("ctlg.subcategories.assign")}</Button>
      <Link href={`/katalog/models?cat=${encodeURIComponent(category.id)}&sub=${encodeURIComponent(id ?? "unassigned")}`} className="inline-flex h-8 items-center rounded-md border px-3 text-sm hover:bg-muted">{t("ctlg.allModels.title")}</Link>
    </div>
    {assigning && <div className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <p className="font-medium">{t("ctlg.subcategories.assign")}</p>
        <p className="text-xs text-muted-foreground">{t("ctlg.subcategories.assignHint")}</p>
      </div>
      <div className="relative max-w-sm"><Search className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("ctlg.filters.search")} /></div>
      <div className="grid max-h-64 grid-cols-1 gap-2 overflow-auto sm:grid-cols-2">
        {available.map((m) => <label key={m.key} className="flex items-center gap-2 rounded-md border p-2 text-sm">
          <input type="checkbox" checked={selected.includes(m.key)} onChange={(e) => setSelected((old) => e.target.checked ? [...old, m.key] : old.filter((k) => k !== m.key))} />
          <span className="min-w-0"><span className="block font-medium">{[m.style, m.name].filter(Boolean).join(" · ")}</span><span className="text-xs text-muted-foreground">{m.brand} · {m.subcategory ?? t("ctlg.subcategories.unassigned")}</span></span>
        </label>)}
        {available.length === 0 && <p className="text-sm text-muted-foreground">{t("ctlg.allModels.noResults")}</p>}
      </div>
      <Button disabled={pending || !selected.length} onClick={() => run(() => assignSubcategoryModelsAction(category.id, id, selected), () => { setSelected([]); setAssigning(false); })}>{t("ctlg.subcategories.move", { count: selected.length })}</Button>
    </div>}
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {shown.map((m) => <li key={m.key} className="flex min-h-32 flex-col rounded-xl border bg-card p-4">
        <Link href={`/katalog?style=${encodeURIComponent(m.key)}`} className="group flex flex-1 flex-col gap-1 hover:text-primary">
          <span className="flex items-start gap-2"><span className="min-w-0 flex-1 font-semibold">{m.style && <span className="block font-mono text-xs font-normal text-muted-foreground">{m.style}</span>}{m.name}</span><ChevronRight className="size-4 shrink-0" /></span>
          <span className="text-xs text-muted-foreground">{[m.brand, m.kind].filter(Boolean).join(" · ")}</span>
          <SwatchRow swatches={m.swatches} total={m.colorCount} />
        </Link>
        {id && <Button className="ml-auto mt-2" variant="ghost" size="xs" disabled={pending} onClick={() => run(() => assignSubcategoryModelsAction(category.id, null, [m.key]))}><X />{t("ctlg.subcategories.detach")}</Button>}
      </li>)}
    </ul>
    {shown.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("ctlg.subcategories.empty")}</p>}
    {adding && <ModelDialog mode={{ kind: "create", brandId: brandId, brandName: brands.find((b) => b.id === brandId)?.name ?? title, catalogPlacement: { categoryId: category.id, subcategoryId: id } }} open onOpenChange={(o) => !o && setAdding(false)} colors={colors} categoryTaxonomyId={effectiveTax} />}
  </div>;
}
