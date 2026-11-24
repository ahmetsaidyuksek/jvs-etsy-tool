import { connection } from "next/server";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PrintCenter, type GroupDTO } from "@/components/print/print-center";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { filterLines, filtersQuery, groupByReceipt, parsePrintFilters } from "@/lib/print/lines";
import { loadPrintLines } from "@/lib/print/queries";
import { currentTimeMs } from "@/lib/sales/queries";

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const fieldClass = "h-8 rounded-md border bg-background px-2 text-sm text-foreground";

async function PrintContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const filters = parsePrintFilters((k) => first(sp[k]));
  const [{ t }, all, products] = await Promise.all([getT(), loadPrintLines(), prisma.blankProduct.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })]);
  const sections = [...new Set(all.map((l) => l.sectionName).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b));
  const groups: GroupDTO[] = groupByReceipt(filterLines(all, filters)).map((g) => ({
    receiptId: g.receiptId,
    createdAt: g.createdAt.toISOString(),
    shipBy: g.shipBy?.toISOString() ?? null,
    lines: g.lines.map((l) => ({ ...l, createdAt: l.createdAt.toISOString(), shipBy: l.shipBy?.toISOString() ?? null })),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("print.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("print.subtitle")}</p>
      </div>

      <form action="/satislar/baski" className="flex flex-wrap items-end gap-3 text-sm" data-testid="print-filters">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("print.filters.from")}
          <input type="date" name="from" defaultValue={filters.from} className={fieldClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("print.filters.to")}
          <input type="date" name="to" defaultValue={filters.to} className={fieldClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("print.filters.section")}
          <select name="section" defaultValue={filters.section} className={fieldClass}>
            <option value="">{t("print.filters.all")}</option>
            {sections.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("print.filters.product")}
          <select name="product" defaultValue={filters.product} className={fieldClass}>
            <option value="">{t("print.filters.all")}</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("print.filters.show")}
          <select name="show" defaultValue={filters.show} className={fieldClass}>
            <option value="unprinted">{t("print.filters.unprinted")}</option>
            <option value="all">{t("print.filters.withPrinted")}</option>
          </select>
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t("print.filters.apply")}
        </button>
        <a href="/satislar/baski" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          {t("print.filters.clear")}
        </a>
      </form>

      <PrintCenter groups={groups} listQuery={filtersQuery(filters)} nowMs={currentTimeMs()} />
    </div>
  );
}

export default function PrintPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <PrintContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
