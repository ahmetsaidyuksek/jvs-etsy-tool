import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BrandView, CatalogHome, CategoryView } from "@/components/catalog/catalog-cards";
import { SubcategoryView } from "@/components/catalog/subcategory-view";
import { listSubcategories, listSubcategoryBrands } from "@/lib/brand-catalog/subcategories";
import { StyleDetail } from "@/components/brand/style-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { listSharedColors, listStyleColors, modelsMockupStatus } from "@/lib/brand-catalog/service";
import { listModelMedia } from "@/lib/brand-catalog/media";
import { getConnectionInfo } from "@/lib/drive";
import { getConnectionStatus } from "@/lib/etsy";
import { getBrandView, getCatalogStyle, getCategoryTree, listCategories } from "@/lib/brand-catalog/tree";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Kartlarla gezinme: /katalog (ana turler; Renkler ayri sayfa /renkler) -> ?cat= (markalar) -> ?brand= (modeller) -> ?style= (model ve renkleri). */
async function CatalogContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;

  const styleKey = first(sp.style);
  if (styleKey) {
    const style = await getCatalogStyle(styleKey);
    if (!style) notFound();
    const [colors, all, media, drive, etsy] = await Promise.all([listStyleColors(style.key), listSharedColors(), listModelMedia(style.key), getConnectionInfo(), getConnectionStatus()]);
    return <StyleDetail key={style.key} style={style} colors={colors} all={all} media={media} driveConnected={drive !== null} storeName={etsy.shopName ?? ""} mockupStatus={(await modelsMockupStatus([{ id: style.key }]))[style.key] ?? { matched: [], missingColors: [], noBox: [], rows: [] }} />;
  }

  const brandId = first(sp.brand);
  if (brandId && !first(sp.sub)) {
    const [b, colors] = await Promise.all([getBrandView(brandId), listSharedColors()]);
    if (!b) notFound();
    const st = await modelsMockupStatus(b.models.map((m) => ({ id: m.key })));
    const warn = Object.fromEntries(b.models.map((m) => [m.key, (st[m.key]?.noBox.length ?? 0) + (m.colorCount > 0 ? (st[m.key]?.missingColors.length ?? 0) : 0)]));
    return <BrandView key={b.id} brand={{ id: b.id, name: b.name, category: b.category }} models={b.models} colors={colors} mockupWarnings={warn} />;
  }

  const catId = first(sp.cat);
  if (catId) {
    const [c, subcategories] = await Promise.all([getCategoryTree(catId), listSubcategories(catId)]);
    if (!c) notFound();
    const subId = first(sp.sub);
    if (subId) {
      const selected = subcategories.find((s) => s.id === subId);
      if (subId !== "unassigned" && !selected) notFound();
      const brands = selected ? await listSubcategoryBrands(c.id, selected.id) : [];
      if (brandId) {
        const brand = brands.find((b) => b.id === brandId);
        if (!selected || !brand) notFound();
        const models = (c.brands.find((b) => b.id === brandId)?.models ?? []).filter((m) => m.subcategoryId === selected.id);
        const st = await modelsMockupStatus(models.map((m) => ({ id: m.key })));
        const warn = Object.fromEntries(models.map((m) => [m.key, (st[m.key]?.noBox.length ?? 0) + (m.colorCount > 0 ? (st[m.key]?.missingColors.length ?? 0) : 0)]));
        return <BrandView key={selected.id + brandId} brand={{ ...brand, category: { id: c.id, name: c.name, taxonomyId: c.taxonomyId } }} subcategory={selected} models={models} colors={await listSharedColors()} mockupWarnings={warn} />;
      }
      return <SubcategoryView key={subId} category={{ id: c.id, name: c.name, taxonomyId: c.taxonomyId }} subcategory={selected ?? null} brands={brands} models={c.brands.flatMap((b) => b.models)} />;
    }
    return <CategoryView subcategories={subcategories} key={c.id} category={{ id: c.id, name: c.name, taxonomyId: c.taxonomyId }} brands={c.brands.map((b) => ({ id: b.id, name: b.name, models: b.models.length, modelNames: b.models.map((m) => m.style || m.name).slice(0, 8) }))} />;
  }

  const categories = await listCategories();
  return <CatalogHome categories={categories} />;
}

export default function CatalogPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <CatalogContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
