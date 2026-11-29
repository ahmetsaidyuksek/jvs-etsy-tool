import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CatalogBrowser } from "@/components/catalog/catalog-browser";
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
  const { t } = await getT();
  const categories = await listCategories();
  const catId = first(sp.cat);
  if (catId && !categories.some((c) => c.id === catId)) notFound();
  const selectedId = catId ?? categories[0]?.id ?? null;
  const selected = selectedId ? await getCategoryTree(selectedId) : null;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("ctlg.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("ctlg.subtitle")}</p>
      </div>
      <CatalogBrowser key={selectedId ?? "-"} categories={categories.map((c) => ({ id: c.id, name: c.name, brands: c.brands, models: c.models }))} selected={selected} />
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
