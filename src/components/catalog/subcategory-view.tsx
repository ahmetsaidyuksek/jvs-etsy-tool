"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { Folder, Plus, Search, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteCategoryAction, deleteSubcategoryAction } from "@/app/(dashboard)/catalog/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { Crumbs, GRID, NavCard, SwatchRow, type Crumb } from "./catalog-cards";
import { CategoryPickerCard } from "./etsy-catalog-tree";
import { ModelDialog } from "./model-dialog";
import { catalogBranchHref, type CatalogBranch } from "@/lib/brand-catalog/hierarchy";
import type { ModelCard } from "@/lib/brand-catalog/tree";
import type { SubcategoryCard } from "@/lib/brand-catalog/subcategories";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import type { TaxonomyTreeNode } from "@/lib/etsy/taxonomy-tree";

type Category = { id: string; name: string; taxonomyId: number | null };
type Brand = { id: string; name: string };
const isUnbranded = (name: string) => name.trim().toLowerCase() === "unbranded";
const addCard = "flex h-full min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-muted-foreground/30 p-4 text-center text-sm font-medium text-muted-foreground hover:border-primary/50 hover:bg-muted/40 hover:text-foreground";

export function SubcategoryView({ category, branch, categories, taxonomy, crumbs, brands, knownBrands, models, colors, unassignedCount = 0, unassigned = false }: {
  category: Category;
  branch: CatalogBranch;
  categories: SubcategoryCard[];
  taxonomy: TaxonomyTreeNode[];
  crumbs: Crumb[];
  brands: Brand[];
  knownBrands: string[];
  models: ModelCard[];
  colors: SharedColorDTO[];
  unassignedCount?: number;
  unassigned?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [pending,start] = useTransition();
  const [query,setQuery] = useState("");
  const [name,setName] = useState("");
  const [selectBrand,setSelectBrand] = useState(false);
  const [modelBrand,setModelBrand] = useState<{id: string | null; name: string; newBrandName?: string} | null>(null);
  const root = branch.localId === category.id;
  const id = root || unassigned ? null : branch.localId;
  const categoryHref = `/catalog?cat=${encodeURIComponent(category.id)}`;
  const title = unassigned ? t("ctlg.subcategories.unassigned") : branch.name;
  const shown = models.filter(m => unassigned ? !m.subcategoryId : !!id && m.subcategoryId === id && !root);
  const direct = unassigned ? shown : shown.filter(m => isUnbranded(m.brand));
  const matching = (value: string) => value.toLowerCase().includes(query.trim().toLowerCase());
  const visibleFolders = branch.children.filter(c => matching(c.name));
  const visibleBrands = brands.filter(b => !isUnbranded(b.name) && shown.some(m=>m.brandId===b.id) && matching(b.name));
  const visibleModels = direct.filter(m => matching([m.name,m.style,m.brand].join(" ")));
  const brandChoices = knownBrands.filter(b => !isUnbranded(b) && b.toLowerCase().includes(name.trim().toLowerCase())).slice(0,30);
  const canAddModel = !!id && branch.taxonomyId !== null;
  const canAddCategory = !unassigned && category.taxonomyId !== null && (root || (branch.taxonomyId !== null && (taxonomy.length === 0 || taxonomy.some(n => n.parentId === branch.taxonomyId))));
  const canDelete = root || (!!id && !branch.children.length);
  const directLink = root || unassigned ? categoryHref : catalogBranchHref(category.id,branch);
  function brandHref(brandId: string) { return `${directLink}&brand=${encodeURIComponent(brandId)}`; }
  function choose(raw: string | null) {
    if (!id) return;
    if (raw === null || isUnbranded(raw)) {
      setSelectBrand(false); setModelBrand({id:null,name:t("ctlg.explorer.unbranded")}); return;
    }
    const clean = raw.trim();
    if (!clean) return;
    setSelectBrand(false);
    const canonical = knownBrands.find(b=>b.toLowerCase()===clean.toLowerCase()) ?? clean;
    setModelBrand({id:null,name:canonical,newBrandName:canonical});
  }
  function remove() {
    if (!window.confirm(root ? t("ctlg.cats.confirmDelete",{name:branch.name,brands:brands.length,models: branch.models+unassignedCount}) : t("ctlg.subcategories.confirmDelete",{name:branch.name}))) return;
    start(async () => {
      const result = root ? await deleteCategoryAction(category.id) : await deleteSubcategoryAction(id!);
      if (!result.ok) {toast.error(result.error);return;}
      router.push(root ? "/catalog" : crumbs.at(-2)?.href ?? categoryHref); router.refresh();
    });
  }
  const allModels = `/catalog/models?cat=${encodeURIComponent(category.id)}` + (unassigned ? "&sub=unassigned" : !root && branch.taxonomyId !== null ? `&node=${branch.taxonomyId}` : id ? `&sub=${encodeURIComponent(id)}` : "");
  return <div className="space-y-5" data-testid={root ? "catalog-category" : "subcategory-view"}>
    <Crumbs items={[{label:t("ctlg.title"),href:"/catalog"},...crumbs.map((c,i)=>i===crumbs.length-1?{label:unassigned?title:c.label}:c)]} />
    <div className="flex flex-wrap items-start gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{t("ctlg.subcategories.homeCounts",{subcategories:branch.children.length,models:unassigned?shown.length:branch.models+(root?unassignedCount:0)})}</p>
      </div>
      <Link href={allModels} className="inline-flex h-8 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted">{t("ctlg.allModels.title")}</Link>
      {canDelete && <Button variant="ghost" size="icon" title={t("ctlg.delete")} aria-label={t("ctlg.delete")} className="text-muted-foreground hover:text-destructive" disabled={pending} onClick={remove}><Trash2 /></Button>}
    </div>
    <div className="relative w-full sm:w-80">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input className="pl-9" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("ctlg.explorer.searchCards")} aria-label={t("ctlg.explorer.searchCards")} />
    </div>
    {(branch.children.length>0 || canAddCategory || root && unassignedCount>0) && <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{t("ctlg.subcategories.title")}</h2>
      <ul className={GRID}>
        {visibleFolders.map(child => <NavCard key={child.key} href={catalogBranchHref(category.id,child)} title={<span className="flex items-center gap-2"><Folder className="size-4 shrink-0 text-muted-foreground" />{child.name}</span>} testId={`subcategory-${child.localId ?? child.key}`}>
          <span className="text-sm text-muted-foreground">{t("ctlg.subcategories.homeCounts",{subcategories:child.children.length,models:child.models})}</span>
        </NavCard>)}
        {root && unassignedCount>0 && <NavCard href={`${categoryHref}&sub=unassigned`} title={t("ctlg.subcategories.unassigned")}><span className="text-sm text-muted-foreground">{t("ctlg.brands.counts",{models:unassignedCount})}</span></NavCard>}
        {canAddCategory && <CategoryPickerCard initialNodes={taxonomy} existing={categories} destination={{id:category.id,name:root?category.name:branch.name,taxonomyId:category.taxonomyId!}} scopeId={branch.taxonomyId ?? undefined} />}
      </ul>
    </section>}
    {!root && !unassigned && (visibleBrands.length>0 || canAddModel) && <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{t("ctlg.allModels.brand")}</h2>
      <ul className={GRID}>
        {visibleBrands.map(b => <NavCard key={b.id} href={brandHref(b.id)} title={<span className="flex items-center gap-2"><Tag className="size-4 shrink-0 text-muted-foreground" />{b.name}</span>} testId={`subcategory-brand-${b.id}`}>
          <span className="text-sm text-muted-foreground">{t("ctlg.brands.counts",{models:shown.filter(m=>m.brandId===b.id).length})}</span>
        </NavCard>)}
        {canAddModel && <li><button type="button" className={addCard} onClick={()=>{setName("");setSelectBrand(true);}} data-testid="catalog-add-model"><Plus className="size-5" />{t("ctlg.explorer.addModel")}</button></li>}
      </ul>
    </section>}
    {visibleModels.length>0 && <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{unassigned?t("ctlg.allModels.title"):t("ctlg.explorer.directModels")}</h2>
      <ul className={GRID}>{visibleModels.map(m=><NavCard key={m.key} href={`/catalog?style=${encodeURIComponent(m.key)}`} title={<span>{m.style && <span className="block text-xs font-mono text-muted-foreground">{m.style}</span>}{m.name}</span>}>
        <span className="text-xs text-muted-foreground">{unassigned?m.brand:t("ctlg.explorer.unbranded")}</span><SwatchRow swatches={m.swatches} total={m.colorCount}/>
      </NavCard>)}</ul>
    </section>}
    {query && !visibleFolders.length && !visibleBrands.length && !visibleModels.length && <p className="text-sm text-muted-foreground">{t("ctlg.explorer.noCards")}</p>}
    <Dialog open={selectBrand} onOpenChange={o=>!pending&&setSelectBrand(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{t("ctlg.explorer.brandPicker")}</DialogTitle><DialogDescription>{t("ctlg.explorer.brandPickerHint")}</DialogDescription></DialogHeader>
        <Input maxLength={80} value={name} placeholder={t("ctlg.explorer.brandPlaceholder")} aria-label={t("ctlg.explorer.brandPicker")} onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter") choose(name);}}/>
        <div className="max-h-48 overflow-y-auto rounded-lg border divide-y">
          <button data-ux-card="" disabled={pending} className="w-full p-3 text-left text-sm font-medium hover:bg-muted" onClick={()=>choose(null)}>{t("ctlg.explorer.unbranded")}</button>
          {brandChoices.map(b=><button key={b} disabled={pending} className="block w-full p-3 text-left text-sm hover:bg-muted" onClick={()=>choose(b)}>{b}</button>)}
        </div>
        <Button busy={pending} disabled={pending||!name.trim()} onClick={()=>choose(name)}>{t("ctlg.explorer.chooseBrand")}</Button>
      </DialogContent>
    </Dialog>
    {modelBrand && id && <ModelDialog mode={{kind:"create",brandId:modelBrand.id,brandName:modelBrand.name,newBrandName:modelBrand.newBrandName,categoryName:category.name,subcategoryName:branch.name,catalogPlacement:{categoryId:category.id,subcategoryId:id}}} open onOpenChange={o=>!o&&setModelBrand(null)} colors={colors} categoryTaxonomyId={branch.taxonomyId}/>}
  </div>;
}
