import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { StyleDetail } from "@/components/brand/style-detail";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { CATALOG_STYLES, findStyle } from "@/lib/brand-catalog/catalog";
import { listLibraryColors } from "@/lib/brand-catalog/service";
import { getT } from "@/lib/i18n/server";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function BrandContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const style = findStyle(first(sp.style));
  if (style) {
    const library = await listLibraryColors();
    return <StyleDetail style={style} library={library} />;
  }
  const { t } = await getT();
  const brands = [...new Set(CATALOG_STYLES.map((s) => s.brand))];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("brand.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("brand.subtitle")}</p>
        <p className="text-xs text-muted-foreground">{t("brand.localNote")}</p>
      </div>
      {brands.map((brand) => (
        <section key={brand} className="space-y-3" data-testid={`brand-group-${brand}`}>
          <h2 className="text-lg font-semibold tracking-tight">{brand}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {CATALOG_STYLES.filter((s) => s.brand === brand).map((s) => (
              <Link key={s.key} href={`/katalog/markalar?style=${s.key}`} className="block rounded-xl focus-visible:outline-2" data-testid={`brand-card-${s.key}`}>
                <Card className="h-full transition-colors hover:bg-muted/40">
                  <CardHeader>
                    <CardTitle>
                      {s.brand} {s.style}
                    </CardTitle>
                    <CardDescription>{s.name}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <p>
                      {t("brand.ozGsm", { oz: s.weightOz, gsm: s.weightGsm })} · {s.fit}
                    </p>
                    <p className="text-muted-foreground">{s.fabric}</p>
                    <p>
                      <span className="text-muted-foreground">{t("brand.sizesLabel")}:</span> {s.sizes.join(", ")}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <Badge variant="secondary">{t("brand.colorCount", { count: s.colors.length })}</Badge>
                      <Badge variant="outline">{s.garmentType}</Badge>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function BrandCatalogPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <BrandContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
