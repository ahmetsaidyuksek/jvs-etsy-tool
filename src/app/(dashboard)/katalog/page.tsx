import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { StyleDetail } from "@/components/brand/style-detail";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import {
  AUDIENCE_FILTERS,
  CATALOG_CATEGORIES,
  CATALOG_STYLES,
  brandsIn,
  countByCategory,
  filterStyles,
  findStyle,
  isAudienceFilter,
  isCatalogCategory,
  isCatalogKind,
  kindsIn,
  type CatalogCategory,
} from "@/lib/brand-catalog/catalog";
import { colorCountsByStyle, listLibraryColors, listStyleColors } from "@/lib/brand-catalog/service";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

type Query = { cat: CatalogCategory; brand: string | null; kind: string | null; aud: string | null; blast: boolean; q: string };

function href(q: Query, patch: Partial<Query>): string {
  const n = { ...q, ...patch };
  const sp = new URLSearchParams();
  if (n.cat !== "clothing") sp.set("cat", n.cat);
  if (n.brand) sp.set("brand", n.brand);
  if (n.kind) sp.set("kind", n.kind);
  if (n.aud) sp.set("aud", n.aud);
  if (n.blast) sp.set("blast", "1");
  if (n.q) sp.set("q", n.q);
  const s = sp.toString();
  return s ? `/katalog?${s}` : "/katalog";
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-pressed={active}
      className={cn("inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors", active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
    >
      {children}
    </Link>
  );
}

async function CatalogContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const style = findStyle(first(sp.style));
  if (style) {
    const [library, colors] = await Promise.all([listLibraryColors(), listStyleColors(style.key)]);
    const siblings = CATALOG_STYLES.filter((s) => s.category === style.category && s.key !== style.key).map((s) => ({ key: s.key, label: `${s.brand} ${s.style} · ${s.name}` }));
    return <StyleDetail style={style} library={library} colors={colors} siblings={siblings} />;
  }

  const { t } = await getT();
  const catRaw = first(sp.cat);
  const q: Query = {
    cat: isCatalogCategory(catRaw) ? catRaw : "clothing",
    brand: first(sp.brand) ?? null,
    kind: isCatalogKind(first(sp.kind)) ? first(sp.kind)! : null,
    aud: isAudienceFilter(first(sp.aud)) ? first(sp.aud)! : null,
    blast: first(sp.blast) === "1",
    q: (first(sp.q) ?? "").slice(0, 60),
  };
  const counts = countByCategory();
  const brands = brandsIn(q.cat);
  if (q.brand && !brands.includes(q.brand)) q.brand = null;
  const kinds = kindsIn(q.cat);
  const list = filterStyles({ category: q.cat, brand: q.brand, kind: isCatalogKind(q.kind) ? q.kind : null, audience: isAudienceFilter(q.aud) ? q.aud : null, colorBlast: q.blast, q: q.q });
  const colorCounts = await colorCountsByStyle();
  const shownBrands = brands.filter((b) => list.some((s) => s.brand === b));
  const isClothing = q.cat === "clothing";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("ctlg.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("ctlg.subtitle")}</p>
        <p className="text-xs text-muted-foreground">{t("brand.localNote")}</p>
      </div>

      <nav aria-label={t("ctlg.categoriesAria")} className="flex flex-wrap gap-2" data-testid="catalog-categories">
        {CATALOG_CATEGORIES.map((c) => (
          <Link
            key={c}
            href={href({ ...q, brand: null, kind: null, aud: null, blast: false }, { cat: c })}
            aria-current={q.cat === c ? "page" : undefined}
            className={cn("inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors", q.cat === c ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted")}
          >
            {t(`ctlg.cat.${c}`)}
            <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{counts[c]}</span>
          </Link>
        ))}
      </nav>

      {counts[q.cat] === 0 ? (
        <Card>
          <CardContent className="space-y-1 py-10 text-center">
            <p className="font-medium">{t(q.cat === "jewelry" ? "ctlg.jewelryEmptyTitle" : "ctlg.emptyTitle")}</p>
            <p className="text-sm text-muted-foreground">{t(q.cat === "jewelry" ? "ctlg.jewelryEmpty" : "ctlg.empty")}</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="space-y-2 rounded-xl border bg-card/50 p-3" data-testid="catalog-filters">
            {brands.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-20 text-xs text-muted-foreground">{t("ctlg.filters.brand")}</span>
                <Chip href={href(q, { brand: null })} active={!q.brand}>
                  {t("ctlg.filters.all")}
                </Chip>
                {brands.map((b) => (
                  <Chip key={b} href={href(q, { brand: b })} active={q.brand === b}>
                    {b === "Genel" ? t("ctlg.genericBrand") : b}
                  </Chip>
                ))}
              </div>
            )}
            {kinds.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-20 text-xs text-muted-foreground">{t("ctlg.filters.kind")}</span>
                <Chip href={href(q, { kind: null })} active={!q.kind}>
                  {t("ctlg.filters.all")}
                </Chip>
                {kinds.map((k) => (
                  <Chip key={k} href={href(q, { kind: k })} active={q.kind === k}>
                    {t(`ctlg.kind.${k}`)}
                  </Chip>
                ))}
                {isClothing && (
                  <Chip href={href(q, { blast: !q.blast })} active={q.blast}>
                    {t("ctlg.filters.colorBlast")}
                  </Chip>
                )}
              </div>
            )}
            {isClothing && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-20 text-xs text-muted-foreground">{t("ctlg.filters.audience")}</span>
                <Chip href={href(q, { aud: null })} active={!q.aud}>
                  {t("ctlg.filters.all")}
                </Chip>
                {AUDIENCE_FILTERS.map((a) => (
                  <Chip key={a} href={href(q, { aud: a })} active={q.aud === a}>
                    {t(`ctlg.aud.${a}`)}
                  </Chip>
                ))}
              </div>
            )}
            <form action="/katalog" className="flex flex-wrap items-center gap-2 pt-1">
              {q.cat !== "clothing" && <input type="hidden" name="cat" value={q.cat} />}
              {q.brand && <input type="hidden" name="brand" value={q.brand} />}
              {q.kind && <input type="hidden" name="kind" value={q.kind} />}
              {q.aud && <input type="hidden" name="aud" value={q.aud} />}
              <input
                name="q"
                defaultValue={q.q}
                placeholder={t("ctlg.filters.search")}
                aria-label={t("ctlg.filters.search")}
                className="h-8 w-64 rounded-md border bg-background px-2 text-sm"
              />
              <span className="text-xs text-muted-foreground" data-testid="catalog-count">
                {t("ctlg.count", { count: list.length })}
              </span>
            </form>
          </div>

          {list.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("ctlg.noMatch")}</p>}

          {shownBrands.map((brand) => (
            <section key={brand} className="space-y-3" data-testid={`brand-group-${brand}`}>
              <h2 className="text-lg font-semibold tracking-tight">
                {brand === "Genel" ? t("ctlg.genericBrand") : brand}{" "}
                <span className="text-sm font-normal text-muted-foreground">({list.filter((s) => s.brand === brand).length})</span>
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {list
                  .filter((s) => s.brand === brand)
                  .map((s) => (
                    <Link key={s.key} href={`/katalog?style=${encodeURIComponent(s.key)}`} className="block rounded-xl focus-visible:outline-2" data-testid={`brand-card-${s.key}`}>
                      <Card className="h-full transition-colors hover:bg-muted/40">
                        <CardHeader>
                          <CardTitle className="text-base">
                            {s.brand === "Genel" ? "" : `${s.brand} `}
                            {s.style}
                          </CardTitle>
                          <CardDescription>{s.name}</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                          {s.weightOz ? (
                            <p>
                              {t("brand.ozGsm", { oz: s.weightOz, gsm: s.weightGsm ?? Math.round(s.weightOz * 33.9) })}
                              {s.fit ? ` · ${s.fit}` : ""}
                            </p>
                          ) : null}
                          <p className="line-clamp-2 text-muted-foreground">
                            <span>{t("brand.sizesLabel")}:</span> {s.sizes.join(", ")}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <Badge variant="outline">{t(`ctlg.kind.${s.kind}`)}</Badge>
                            {s.audience && <Badge variant="outline">{t(`ctlg.audience.${s.audience}`)}</Badge>}
                            {s.colorBlast && <Badge variant="outline">Color Blast</Badge>}
                            <Badge variant={colorCounts[s.key] ? "secondary" : "outline"} className={cn(!colorCounts[s.key] && "text-muted-foreground")}>
                              {colorCounts[s.key] ? t("brand.colorCount", { count: colorCounts[s.key] }) : t("ctlg.noColors")}
                            </Badge>
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  ))}
              </div>
            </section>
          ))}
        </>
      )}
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
