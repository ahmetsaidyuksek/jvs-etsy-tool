import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BrandView, CatalogHome, CategoryView } from "@/components/catalog/catalog-cards";
import { StyleDetail } from "@/components/brand/style-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { listSharedColors, listStyleColors } from "@/lib/brand-catalog/service";
import { getBrandView, getCatalogStyle, getCategoryTree, listCatalogStyles, listCategories } from "@/lib/brand-catalog/tree";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Kartlarla gezinme: /katalog (Renkler + ana turler) -> ?cat= (markalar) -> ?brand= (modeller) -> ?style= (model ve renkleri). */
async function CatalogContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;

  const styleKey = first(sp.style);
  if (styleKey) {
    const style = await getCatalogStyle(styleKey);
    if (!style) notFound();
    const [colors, all, styles] = await Promise.all([listStyleColors(style.key), listSharedColors(), listCatalogStyles()]);
    const siblings = styles.filter((s) => s.categoryId === style.categoryId && s.key !== style.key).map((s) => ({ key: s.key, label: `${s.brand}${s.style ? ` ${s.style}` : ""} · ${s.name}` }));
    return <StyleDetail key={style.key} style={style} colors={colors} all={all} siblings={siblings} />;
  }

  const brandId = first(sp.brand);
  if (brandId) {
    const b = await getBrandView(brandId);
    if (!b) notFound();
    return <BrandView key={b.id} brand={{ id: b.id, name: b.name, category: b.category }} models={b.models} />;
  }

  const catId = first(sp.cat);
  if (catId) {
    const c = await getCategoryTree(catId);
    if (!c) notFound();
    return <CategoryView key={c.id} category={{ id: c.id, name: c.name }} brands={c.brands.map((b) => ({ id: b.id, name: b.name, models: b.models.length, modelNames: b.models.map((m) => m.style || m.name).slice(0, 8) }))} />;
  }

  const [categories, colors] = await Promise.all([listCategories(), listSharedColors()]);
  return <CatalogHome categories={categories} colors={{ count: colors.length, swatches: colors.slice(0, 12).map((c) => ({ name: c.name, hex: c.hex })) }} />;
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
