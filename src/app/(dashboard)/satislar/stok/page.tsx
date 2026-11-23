import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RuleEditor, type RuleProfile } from "@/components/stock/rule-editor";
import { StockManager } from "@/components/stock/stock-manager";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n/config";
import type { TranslationKey } from "@/lib/i18n/types";
import { detectPrefixes } from "@/lib/stock/resolve";
import { loadMovements, loadNeeds, loadProducts, loadRuleViews } from "@/lib/stock/queries";
import { rowToLegacyView } from "@/lib/variations/legacy";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

const TABS = ["stock", "needs", "movements", "mapping"] as const;
type Tab = (typeof TABS)[number];
const INTL: Record<Locale, string> = { tr: "tr-TR", en: "en-US", de: "de-DE" };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function StockContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const raw = first(sp.tab);
  const tab: Tab = (TABS as readonly string[]).includes(raw ?? "") ? (raw as Tab) : "stock";
  const onlyMissing = first(sp.missing) !== "0";
  const { t, locale } = await getT();

  const header = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight">{t("stock.title")}</h1>
      <p className="max-w-3xl text-sm text-muted-foreground">{t("stock.subtitle")}</p>
    </div>
  );
  const tabs = (
    <nav className="inline-flex flex-wrap gap-1 rounded-lg border p-1" data-testid="stock-tabs">
      {TABS.map((id) => (
        <Link
          key={id}
          href={id === "stock" ? "/satislar/stok" : `/satislar/stok?tab=${id}`}
          aria-current={id === tab ? "page" : undefined}
          className={buttonVariants({ variant: id === tab ? "default" : "ghost", size: "sm" })}
        >
          {t(`stock.tabs.${id}` as TranslationKey)}
        </Link>
      ))}
    </nav>
  );

  if (tab === "stock") {
    const [products, profiles] = await Promise.all([loadProducts(), prisma.listingProfile.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })]);
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        <StockManager products={products} profiles={profiles} />
      </div>
    );
  }

  if (tab === "needs") {
    const [{ needs, unmatched }, products] = await Promise.all([loadNeeds(), prisma.blankProduct.findMany({ select: { id: true, name: true } })]);
    const name = new Map(products.map((p) => [p.id, p.name]));
    const rows = onlyMissing ? needs.filter((n) => n.toOrder > 0 || n.missing > 0) : needs;
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        {unmatched > 0 && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("stock.needs.unmatched", { count: unmatched })}</p>}
        <Card>
          <CardHeader>
            <CardTitle>{t("stock.needs.title")}</CardTitle>
            <CardDescription>{t("stock.needs.description")}</CardDescription>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Link href="/satislar/stok?tab=needs" className={buttonVariants({ variant: onlyMissing ? "default" : "ghost", size: "sm" })}>
                {t("stock.needs.onlyMissing")}
              </Link>
              <Link href="/satislar/stok?tab=needs&missing=0" className={buttonVariants({ variant: onlyMissing ? "ghost" : "default", size: "sm" })}>
                {t("stock.needs.all")}
              </Link>
              <a href="/api/stock/supplier-order" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ml-auto")} data-testid="supplier-export">
                <Download className="size-4" />
                {t("stock.needs.export")}
              </a>
            </div>
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{needs.length === 0 ? t("stock.needs.noneAtAll") : t("stock.needs.empty")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("stock.needs.product")}</TableHead>
                    <TableHead>{t("stock.needs.color")}</TableHead>
                    <TableHead>{t("stock.needs.size")}</TableHead>
                    <TableHead className="text-right">{t("stock.needs.needed")}</TableHead>
                    <TableHead className="text-right">{t("stock.needs.inStock")}</TableHead>
                    <TableHead className="text-right">{t("stock.needs.missing")}</TableHead>
                    <TableHead className="text-right">{t("stock.needs.toOrder")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((n) => (
                    <TableRow key={`${n.productId}|${n.color}|${n.size}`}>
                      <TableCell className="font-medium">{name.get(n.productId) ?? n.productId}</TableCell>
                      <TableCell>{n.color}</TableCell>
                      <TableCell>{n.size}</TableCell>
                      <TableCell className="text-right tabular-nums">{n.needed}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", n.inStock < 0 && "text-destructive")}>{n.inStock}</TableCell>
                      <TableCell className="text-right tabular-nums">{n.missing > 0 ? <Badge variant="outline" className="border-destructive/40 text-destructive">{n.missing}</Badge> : 0}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{n.toOrder}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (tab === "movements") {
    const moves = await loadMovements(200);
    const fmt = new Intl.DateTimeFormat(INTL[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" });
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        <Card>
          <CardHeader>
            <CardTitle>{t("stock.movements.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            {moves.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("stock.movements.empty")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("stock.movements.time")}</TableHead>
                    <TableHead>{t("stock.movements.product")}</TableHead>
                    <TableHead>{t("stock.movements.variant")}</TableHead>
                    <TableHead className="text-right">{t("stock.movements.change")}</TableHead>
                    <TableHead>{t("stock.movements.reason")}</TableHead>
                    <TableHead>{t("stock.movements.order")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {moves.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap">{fmt.format(m.at)}</TableCell>
                      <TableCell>{m.product}</TableCell>
                      <TableCell>
                        {m.color} / {m.size}
                      </TableCell>
                      <TableCell className={cn("text-right font-medium tabular-nums", m.delta < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>{m.delta > 0 ? `+${m.delta}` : m.delta}</TableCell>
                      <TableCell>
                        {t(`stock.movements.reasons.${m.reason}` as TranslationKey)}
                        {m.note === "revert" ? ` (${t("stock.movements.revert")})` : m.note ? ` · ${m.note}` : ""}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{m.transactionId ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // mapping
  const [profileRows, products, rules] = await Promise.all([
    prisma.listingProfile.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.blankProduct.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    loadRuleViews(),
  ]);
  const profiles: RuleProfile[] = profileRows.map((p) => {
    const legacy = rowToLegacyView(p);
    const sizes = legacy.sizes.map((s) => s.value);
    return { id: p.id, name: p.name, sizes, colors: legacy.colors.map((c) => c.value), prefixes: detectPrefixes(sizes) };
  });
  return (
    <div className="space-y-6">
      {header}
      {tabs}
      <h2 className="text-lg font-semibold tracking-tight">{t("stock.mapping.title")}</h2>
      <RuleEditor profiles={profiles} products={products} rules={rules} />
    </div>
  );
}

export default function StockPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <StockContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
