import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CategoryGrid } from "@/components/catalog/category-grid";
import { CategoryView } from "@/components/catalog/category-view";
import { StyleDetail } from "@/components/brand/style-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { listLibraryColors, listStyleColors } from "@/lib/brand-catalog/service";
import { getCatalogStyle, getCategoryTree, listCatalogStyles, listCategories } from "@/lib/brand-catalog/tree";
import { getT } from "@/lib/i18n/server";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** /katalog -> ana turler; ?cat=<id> -> markalar ve modeller; ?style=<model id> -> model ayrintisi (renkler). */
async function CatalogContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const styleKey = first(sp.style);
  if (styleKey) {
    const style = await getCatalogStyle(styleKey);
    if (!style) notFound();
    const [library, colors, all] = await Promise.all([listLibraryColors(), listStyleColors(style.key), listCatalogStyles()]);
    const siblings = all.filter((s) => s.categoryId === style.categoryId && s.key !== style.key).map((s) => ({ key: s.key, label: `${s.brand}${s.style ? ` ${s.style}` : ""} · ${s.name}` }));
    return <StyleDetail key={style.key} style={style} library={library} colors={colors} siblings={siblings} />;
  }
  const catId = first(sp.cat);
  if (catId) {
    const tree = await getCategoryTree(catId);
    if (!tree) notFound();
    return <CategoryView category={tree} />;
  }
  const { t } = await getT();
  const categories = await listCategories();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("ctlg.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("ctlg.subtitle")}</p>
        <p className="text-xs text-muted-foreground">{t("brand.localNote")}</p>
      </div>
      <CategoryGrid categories={categories} />
    </div>
  );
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
