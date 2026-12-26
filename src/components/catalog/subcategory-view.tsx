"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { ChevronRight, Folder, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteCategoryAction, deleteSubcategoryAction } from "@/app/(dashboard)/catalog/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { Crumbs, GRID, type Crumb } from "./catalog-cards";
import { CategoryPickerCard } from "./etsy-catalog-tree";
import { ModelDialog } from "./model-dialog";
import { catalogBranchHref, type CatalogBranch } from "@/lib/brand-catalog/hierarchy";
import type { ModelIndexRow } from "@/lib/brand-catalog/model-index";
import {BranchModels} from "./branch-models";
import type { SubcategoryCard } from "@/lib/brand-catalog/subcategories";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import type { TaxonomyTreeNode } from "@/lib/etsy/taxonomy-tree";

type Category = { id: string; name: string; taxonomyId: number | null };
const isUnbranded = (name: string) => name.trim().toLowerCase() === "unbranded";

export function SubcategoryView({ category, branch, categories, taxonomy, crumbs, brandCount, knownBrands, models, colors, unassignedCount = 0, unassigned = false }: {
  category: Category;
  branch: CatalogBranch;
  categories: SubcategoryCard[];
  taxonomy: TaxonomyTreeNode[];
  crumbs: Crumb[];
  brandCount: number;
  knownBrands: string[];
  models: ModelIndexRow[];
  colors: SharedColorDTO[];
  unassignedCount?: number;
  unassigned?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [pending,start] = useTransition();
  const [name,setName] = useState("");
  const [selectBrand,setSelectBrand] = useState(false);
  const [modelBrand,setModelBrand] = useState<{id: string | null; name: string; newBrandName?: string} | null>(null);
  const root = branch.localId === category.id;
  const id = root || unassigned ? null : branch.localId;
  const categoryHref = `/catalog?cat=${encodeURIComponent(category.id)}`;
  const title = unassigned ? t("ctlg.subcategories.unassigned") : branch.name;
  const brandChoices = knownBrands.filter(b => !isUnbranded(b) && b.toLowerCase().includes(name.trim().toLowerCase())).slice(0,30);
  const canAddModel = !!id && branch.taxonomyId !== null;
  const canAddCategory = !unassigned && category.taxonomyId !== null && (root || (branch.taxonomyId !== null && (taxonomy.length === 0 || taxonomy.some(n => n.parentId === branch.taxonomyId))));
  const canDelete = root || (!!id && !branch.children.length);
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
    if (!window.confirm(root ? t("ctlg.cats.confirmDelete",{name:branch.name,brands:brandCount,models: branch.models+unassignedCount}) : t("ctlg.subcategories.confirmDelete",{name:branch.name}))) return;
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
      <div className="min-w-0 basis-full sm:flex-1">
        <h1 className="break-words text-xl font-semibold tracking-tight">{title}</h1>
      </div>
      {canAddCategory && <CategoryPickerCard initialNodes={taxonomy} existing={categories} destination={{id:category.id,name:root?category.name:branch.name,taxonomyId:category.taxonomyId!}} scopeId={branch.taxonomyId ?? undefined} />}
      {canAddModel && <Button size="sm" onClick={()=>{setName("");setSelectBrand(true);}} data-testid="catalog-add-model"><Plus/>{t("ctlg.explorer.addModel")}</Button>}
      <Link href={allModels} className="inline-flex h-8 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted">{t("ctlg.allModels.title")}</Link>
      {canDelete && <Button variant="ghost" size="icon" title={t("ctlg.delete")} aria-label={t("ctlg.delete")} className="text-muted-foreground hover:text-destructive" disabled={pending} onClick={remove}><Trash2 /></Button>}
    </div>
    {(branch.children.length>0 || root && unassignedCount>0) && <section className="space-y-2">
      <h2 className="text-sm font-semibold">{t("ctlg.subcategories.title")}</h2>
      <ul className={GRID}>
        {branch.children.map(child=><FolderLink key={child.key} href={catalogBranchHref(category.id,child)}
          name={child.name} count={child.models} testId={"subcategory-"+(child.localId??child.key)}/>)}
        {root && unassignedCount>0 && <FolderLink href={categoryHref+"&sub=unassigned"} name={t("ctlg.subcategories.unassigned")} count={unassignedCount} testId="subcategory-unassigned"/>}
      </ul>
    </section>}
    <BranchModels rows={models}/>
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

function FolderLink({href,name,count,testId}:{href:string;name:string;count:number;testId:string}){
  const t=useT();
  return <li className="min-w-0">
    <Link href={href} data-testid={testId} className="group flex h-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 transition-colors hover:border-primary/50 hover:bg-muted/40">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Folder className="size-4"/></span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-semibold">{name}</span>
        <span className="text-xs text-muted-foreground">{count===1?t("ctlg.explorer.oneModel"):t("ctlg.brands.counts",{models:count})}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"/>
    </Link>
  </li>;
}
