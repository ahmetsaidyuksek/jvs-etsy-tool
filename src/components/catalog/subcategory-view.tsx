"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronRight, Plus, Tag } from "lucide-react";
import { toast } from "sonner";
import { addSubcategoryBrandAction, deleteSubcategoryAction } from "@/app/(dashboard)/katalog/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { Crumbs, SwatchRow } from "./catalog-cards";
import type { ModelCard } from "@/lib/brand-catalog/tree";
import type { SubcategoryCard } from "@/lib/brand-catalog/subcategories";
import { useTaxonomyPath } from "./taxonomy-field";

type Category = { id: string; name: string; taxonomyId: number | null };
export function SubcategoryView({ category, subcategory, brands, models }: {
  category: Category;
  subcategory: SubcategoryCard | null;
  brands: { id: string; name: string }[];
  models: ModelCard[];
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const id = subcategory?.id ?? null;
  const title = subcategory?.name ?? t("ctlg.subcategories.unassigned");
  const shown = models.filter((m) => (m.subcategoryId ?? null) === id);
  const categoryHref = `/katalog?cat=${encodeURIComponent(category.id)}`;
  const taxPath = useTaxonomyPath(subcategory?.taxonomyId);
  function brandHref(brandId: string) { return `${categoryHref}&sub=${encodeURIComponent(id!)}&brand=${encodeURIComponent(brandId)}`; }
  function add() {
    if (!id || !name.trim()) return;
    start(async () => {
      const result = await addSubcategoryBrandAction(category.id, id, name.trim());
      if (!result.ok) { toast.error(result.error); return; }
      setName(""); setAdding(false);
      router.push(brandHref(result.data.id)); router.refresh();
    });
  }
  return <div className="space-y-5" data-testid="subcategory-view">
    <Crumbs items={[{ label: t("ctlg.title"), href: "/katalog" }, { label: category.name, href: categoryHref }, { label: title }]} />
    <div className="flex flex-wrap items-center gap-2">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <span className="text-sm text-muted-foreground">{t("ctlg.brands.counts", { models: shown.length })}</span>
      <Link href={`/katalog/models?cat=${encodeURIComponent(category.id)}&sub=${encodeURIComponent(id ?? "unassigned")}`} className="ml-auto inline-flex h-8 items-center rounded-md border px-3 text-sm hover:bg-muted">{t("ctlg.allModels.title")}</Link>
      {subcategory && <Button variant="ghost" className="text-destructive" size="sm" disabled={pending} onClick={() => {
        if (!window.confirm(t("ctlg.subcategories.confirmDelete", { name: subcategory.name }))) return;
        start(async () => { const result = await deleteSubcategoryAction(subcategory.id); if (!result.ok) { toast.error(result.error); return; } router.push(categoryHref); router.refresh(); });
      }}>{t("ctlg.delete")}</Button>}
    </div>
    {taxPath && <p className="text-xs text-muted-foreground">{taxPath} · Etsy #{subcategory?.taxonomyId}</p>}
    {subcategory ? <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {brands.map((b) => <li key={b.id}>
        <Link href={brandHref(b.id)} data-testid={`subcategory-brand-${b.id}`} className="group flex min-h-32 flex-col gap-2 rounded-xl border bg-card p-4 hover:bg-muted/40">
          <span className="flex items-center gap-2 font-semibold"><Tag className="size-4 text-muted-foreground" />{b.name}<ChevronRight className="ml-auto size-4 text-muted-foreground" /></span>
          <span className="text-sm text-muted-foreground">{t("ctlg.brands.counts", { models: shown.filter((m) => m.brandId === b.id).length })}</span>
        </Link>
      </li>)}
      <li>{adding ? <div className="flex min-h-32 flex-col justify-center gap-2 rounded-xl border border-dashed p-4">
        <Input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if(e.key === "Enter") void add(); }} placeholder={t("ctlg.brands.newPlaceholder")} autoFocus />
        <div className="flex gap-2"><Button disabled={pending || !name.trim()} onClick={add}>{t("ctlg.brands.add")}</Button><Button variant="ghost" onClick={() => setAdding(false)}>{t("mlib.colors.cancel")}</Button></div>
      </div> : <button type="button" onClick={() => setAdding(true)} className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-sm text-muted-foreground hover:bg-muted/40">
        <Plus className="size-5" />{t("ctlg.brands.add")}
      </button>}</li>
    </ul> : <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{shown.map((m) => <li key={m.key}><Link href={`/katalog?style=${encodeURIComponent(m.key)}`} className="block rounded-xl border bg-card p-4 hover:bg-muted/40"><p className="font-semibold">{m.name}</p><p className="text-xs text-muted-foreground">{m.brand} · {m.style}</p><SwatchRow swatches={m.swatches} total={m.colorCount} /></Link></li>)}</ul>}
  </div>;
}
