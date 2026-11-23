import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DesignThumb } from "@/components/print/design-thumb";
import { PrintNowButton } from "@/components/print/print-now-button";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { filterLines, filtersQuery, groupByReceipt, parsePrintFilters } from "@/lib/print/lines";
import { loadPrintLines } from "@/lib/print/queries";
import type { Locale } from "@/lib/i18n/config";

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const INTL: Record<Locale, string> = { tr: "tr-TR", en: "en-US", de: "de-DE" };

/** Yazdirmaya uygun baski listesi: onay kutulari, siparis no, tasarim kucuk resmi, renk, beden. Yazdirirken kenar cubugu ve ust cubuk gizlenir. */
async function ListContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const filters = parsePrintFilters((k) => first(sp[k]));
  const ids = new Set((first(sp.ids) ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 200));
  const [{ t, locale }, all] = await Promise.all([getT(), loadPrintLines()]);
  let lines = filterLines(all, filters);
  if (ids.size > 0) lines = lines.filter((l) => ids.has(l.transactionId));
  const groups = groupByReceipt(lines);
  const back = filtersQuery(filters);
  const today = new Intl.DateTimeFormat(INTL[locale], { dateStyle: "medium", timeZone: "UTC" }).format(new Date());

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 print:max-w-none" data-testid="print-sheet">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={back ? `/satislar/baski?${back}` : "/satislar/baski"} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="size-4" />
          {t("print.list.back")}
        </Link>
        <PrintNowButton label={t("print.list.printNow")} />
      </div>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("print.list.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("print.list.generated", { date: today })}</p>
      </div>

      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("print.list.empty")}</p>
      ) : (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b-2 text-left text-xs uppercase text-muted-foreground">
              <th className="w-10 px-2 py-2">{t("print.list.done")}</th>
              <th className="px-2 py-2">{t("print.list.order")}</th>
              <th className="px-2 py-2">{t("print.list.design")}</th>
              <th className="px-2 py-2">{t("print.list.sku")}</th>
              <th className="px-2 py-2">{t("print.list.color")}</th>
              <th className="px-2 py-2">{t("print.list.size")}</th>
              <th className="px-2 py-2 text-right">{t("print.list.qty")}</th>
              <th className="px-2 py-2">{t("print.list.blank")}</th>
            </tr>
          </thead>
          <tbody>
            {groups.flatMap((g) =>
              g.lines.map((l, i) => (
                <tr key={l.transactionId} className="break-inside-avoid border-b align-middle">
                  <td className="px-2 py-2">
                    <span className="inline-block size-5 rounded-[3px] border-2 border-foreground/70" aria-hidden />
                  </td>
                  <td className="px-2 py-2 tabular-nums">
                    {i === 0 ? <span className="font-medium">{g.receiptId}</span> : <span className="text-muted-foreground">″</span>}
                    <span className="text-muted-foreground"> #{l.lineNo}</span>
                  </td>
                  <td className="px-2 py-2">
                    <DesignThumb fileId={l.files[0]?.id ?? null} size={200} className="size-14" alt={l.skuCode ?? l.sku} />
                  </td>
                  <td className="px-2 py-2 font-medium">
                    {l.skuCode ?? (l.sku || "—")}
                    {l.designNumber != null && <span className="font-normal text-muted-foreground">-{l.designNumber}</span>}
                    {l.files.length > 1 && <span className="ml-1 text-xs font-normal text-muted-foreground">({l.files.length}×)</span>}
                  </td>
                  <td className="px-2 py-2">{l.color ?? "—"}</td>
                  <td className="px-2 py-2">{l.size ?? "—"}</td>
                  <td className="px-2 py-2 text-right text-base font-semibold tabular-nums">{l.quantity}</td>
                  <td className="px-2 py-2 text-xs text-muted-foreground">{l.blank.ok ? l.blank.productName : t("print.blank.unmatched")}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function PrintListPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ListContent searchParams={searchParams} />
    </Suspense>
  );
}
