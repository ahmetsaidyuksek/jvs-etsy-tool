import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CatalogTabs } from "@/components/catalog/catalog-tabs";
import { BrandView, CatalogHome, type Crumb } from "@/components/catalog/catalog-cards";
import { SubcategoryView } from "@/components/catalog/subcategory-view";
import {listModelIndex} from "@/lib/brand-catalog/model-index-query";
import { listSubcategories, listSubcategoryBrands } from "@/lib/brand-catalog/subcategories";
import { modelsForBranch, buildCatalogHierarchy, catalogBranchHref, findCatalogPath, type CatalogBranch } from "@/lib/brand-catalog/hierarchy";
import { StyleDetail } from "@/components/brand/style-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { listSharedColors, listStyleColors, modelsMockupStatus } from "@/lib/brand-catalog/service";
import { listModelMedia } from "@/lib/brand-catalog/media";
import { getConnectionInfo } from "@/lib/drive";
import { getConnectionStatus } from "@/lib/etsy";
import { getBrandView, getCatalogStyle, listCategories } from "@/lib/brand-catalog/tree";
import { loadTaxonomyTree } from "@/lib/etsy/load-options";
import { prisma } from "@/lib/db";
import { listDirectoryBrandNames } from "@/lib/brand-catalog/brand-directory";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const crumbsFor = (categoryId: string, path: CatalogBranch[]): Crumb[] => path.map(b=>({label:b.name,href:catalogBranchHref(categoryId,b)}));

async function CatalogContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireOwnerWorkspaceSession();
  const sp = await searchParams;

  const styleKey = first(sp.style);
  if (styleKey) {
    const style = await getCatalogStyle(styleKey);
    if (!style) notFound();
    const [colors, all, media, drive, etsy, subcategories, taxonomy] = await Promise.all([
      listStyleColors(style.key), listSharedColors(), listModelMedia(style.key), getConnectionInfo(), getConnectionStatus(),
      style.subcategoryId ? listSubcategories(style.categoryId) : Promise.resolve([]),
      style.subcategoryId ? loadTaxonomyTree().catch(()=>[]) : Promise.resolve([]),
    ]);
    const rootTaxonomyId = style.subcategoryId ? (await prisma.catalogCategory.findUnique({where:{id:style.categoryId},select:{taxonomyId:true}}))?.taxonomyId ?? null : style.categoryTaxonomyId ?? null;
    const hierarchy = buildCatalogHierarchy({id:style.categoryId,name:style.category,taxonomyId:rootTaxonomyId},subcategories,taxonomy);
    const path = style.subcategoryId ? findCatalogPath(hierarchy,n=>n.localId===style.subcategoryId) : [hierarchy];
    return <StyleDetail key={style.key} categoryCrumbs={path ? crumbsFor(style.categoryId,path) : undefined} style={style} colors={colors} all={all} media={media} driveConnected={drive !== null} storeName={etsy.shopName ?? ""} mockupStatus={(await modelsMockupStatus([{ id: style.key }]))[style.key] ?? { matched: [], missingColors: [], noBox: [], rows: [] }} />;
  }

  const brandId = first(sp.brand);
  const catId = first(sp.cat);
  const subId = first(sp.sub);
  const nodeId = first(sp.node);
  if (brandId && !subId && !nodeId) {
    const [b, colors] = await Promise.all([getBrandView(brandId), listSharedColors()]);
    if (!b || catId && b.category.id!==catId) notFound();
    const st = await modelsMockupStatus(b.models.map((m) => ({ id: m.key })));
    const warn = Object.fromEntries(b.models.map((m) => [m.key, (st[m.key]?.noBox.length ?? 0) + (m.colorCount > 0 ? (st[m.key]?.missingColors.length ?? 0) : 0)]));
    return <BrandView key={b.id} brand={{ id: b.id, name: b.name, category: b.category }} models={b.models} colors={colors} mockupWarnings={warn} />;
  }
  if (catId) {
    const [c, subcategories, taxonomy, models] = await Promise.all([
      prisma.catalogCategory.findUnique({where:{id:catId},select:{id:true,name:true,taxonomyId:true,_count:{select:{brands:true}}}}),
      listSubcategories(catId),loadTaxonomyTree().catch(()=>[]),brandId?[]:listModelIndex(catId),
    ]);
    if (!c) notFound();
    const root = {id:c.id,name:c.name,taxonomyId:c.taxonomyId};
    const tree = buildCatalogHierarchy(root,subcategories,taxonomy);
    let path: CatalogBranch[] | null = [tree];
    if (subId && subId !== "unassigned") path = findCatalogPath(tree,b=>b.localId===subId);
    else if (nodeId) path = findCatalogPath(tree,b=>b.taxonomyId===Number(nodeId));
    if (!path) notFound();
    const selected = subId === "unassigned"
      ? {key:"unassigned",localId:null,taxonomyId:null,name:"",directModels:0,models:0,children:[]}
      : path.at(-1)!;
    const subcategory = selected.localId && selected.localId!==catId ? subcategories.find(s=>s.id===selected.localId) : undefined;
    const crumbs = crumbsFor(catId,path);
    if (brandId) {
      if (!subcategory) notFound();
      const [brand,colors]=await Promise.all([getBrandView(brandId),listSharedColors()]);
      if (!brand || brand.category.id!==catId) notFound();
      const selectedModels = brand.models.filter(m=>m.subcategoryId===subcategory.id);
      if (!selectedModels.length && !(await listSubcategoryBrands(catId,subcategory.id)).some(b=>b.id===brandId)) notFound();
      const st = await modelsMockupStatus(selectedModels.map((m)=>({id:m.key})));
      const warn = Object.fromEntries(selectedModels.map(m=>[m.key,(st[m.key]?.noBox.length??0)+(m.colorCount>0?(st[m.key]?.missingColors.length??0):0)]));
      return <BrandView key={subcategory.id+brandId} categoryCrumbs={crumbs} brand={{id:brand.id,name:brand.name,category:root}} subcategory={subcategory} models={selectedModels} colors={colors} mockupWarnings={warn}/>;
    }
    const [colors,existingNames] = subcategory ? await Promise.all([listSharedColors(),listDirectoryBrandNames()]) : [[],[]];
    return <SubcategoryView key={catId+":"+selected.key} category={root} branch={selected} categories={subcategories} taxonomy={taxonomy} crumbs={subId==="unassigned"?[...crumbs,{label:""}]:crumbs} brandCount={c._count.brands} knownBrands={existingNames} models={modelsForBranch(models,selected,catId)} colors={colors} unassignedCount={models.filter(m=>!m.subcategoryId).length} unassigned={subId==="unassigned"}/>;
  }

  const [categories,taxonomy] = await Promise.all([listCategories(), loadTaxonomyTree().catch(()=>[])]);
  return <CatalogHome categories={categories} taxonomy={taxonomy}/>;
}

function CatalogPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <div className="mx-auto w-full max-w-[1600px] space-y-5"><CatalogTabs active="categories"/><Suspense fallback={<Skeleton className="h-96 w-full" />}><CatalogContent searchParams={searchParams} /></Suspense></div>;
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/catalog" {...props} owner={()=><CatalogPage {...props}/>}/>;
}
