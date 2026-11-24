"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, ExternalLink, ListChecks, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PrintedCheckbox } from "@/components/sales/printed-checkbox";
import { ShipByBadge } from "@/components/sales/ship-by-badge";
import { DesignThumb } from "@/components/print/design-thumb";
import { useLocale, useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { uniqueNames, zipEntryName, type PrintFile, type PrintLine } from "@/lib/print/lines";
import { cn } from "@/lib/utils";

export type LineDTO = Omit<PrintLine, "createdAt" | "shipBy"> & { createdAt: string; shipBy: string | null };
export type GroupDTO = { receiptId: string; createdAt: string; shipBy: string | null; lines: LineDTO[] };

const INTL: Record<string, string> = { tr: "tr-TR", en: "en-US", de: "de-DE" };
const MAX_LIST_IDS = 150;

/** Baski ZIP: secili kalemlerin tum tasarim dosyalarini kimlik dogrulamali rotadan indirip tarayicida zipler. */
async function buildZip(lines: LineDTO[], onProgress: (done: number, total: number) => void): Promise<{ blob: Blob; ok: number; failed: number }> {
  const { zipSync } = await import("fflate");
  const jobs: { line: LineDTO; file: PrintFile }[] = lines.flatMap((line) => line.files.map((file) => ({ line, file })));
  const names = uniqueNames(jobs.map((j) => zipEntryName(j.line, j.file)));
  const entries: Record<string, Uint8Array> = {};
  const cache = new Map<string, Promise<Uint8Array | null>>();
  let done = 0;
  let failed = 0;
  const fetchOne = (id: string) => {
    let p = cache.get(id);
    if (!p) {
      p = fetch(`/api/drive/file/${encodeURIComponent(id)}`)
        .then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null))
        .catch(() => null);
      cache.set(id, p);
    }
    return p;
  };
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      const data = await fetchOne(jobs[i].file.id);
      if (data) entries[names[i]] = data;
      else failed++;
      onProgress(++done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));
  // PNG zaten sikisik: depolama (seviye 0) hizli ve yeterli
  const zipped = zipSync(entries, { level: 0 });
  return { blob: new Blob([zipped.buffer as ArrayBuffer], { type: "application/zip" }), ok: Object.keys(entries).length, failed };
}

export function PrintCenter({ groups, listQuery, nowMs }: { groups: GroupDTO[]; listQuery: string; nowMs: number }) {
  const t = useT();
  const locale = useLocale();
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(INTL[locale] ?? "tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }), [locale]);
  const allLines = useMemo(() => groups.flatMap((g) => g.lines), [groups]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const totalQty = allLines.reduce((s, l) => s + l.quantity, 0);
  const selectedLines = allLines.filter((l) => selected.has(l.transactionId));
  const allSelected = allLines.length > 0 && selectedLines.length === allLines.length;

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  const listHref = (() => {
    const ids = selectedLines.slice(0, MAX_LIST_IDS).map((l) => l.transactionId);
    const qs = new URLSearchParams(listQuery);
    if (ids.length) qs.set("ids", ids.join(","));
    const s = qs.toString();
    return s ? `/satislar/baski/liste?${s}` : "/satislar/baski/liste";
  })();

  async function download() {
    if (selectedLines.length === 0) return toast.info(t("print.zip.noSelection"));
    if (selectedLines.every((l) => l.files.length === 0)) return toast.info(t("print.zip.noFiles"));
    setProgress({ done: 0, total: selectedLines.reduce((s, l) => s + l.files.length, 0) });
    try {
      const { blob, ok, failed } = await buildZip(selectedLines, (done, total) => setProgress({ done, total }));
      if (ok > 0) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `print-files-${new Date().toISOString().slice(0, 10)}.zip`;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        toast.success(t("print.zip.done", { count: ok }));
      }
      if (failed > 0) toast.error(t("print.zip.failed", { count: failed }));
    } catch {
      toast.error(t("print.zip.error"));
    } finally {
      setProgress(null);
    }
  }

  if (groups.length === 0) {
    return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("print.empty")}</p>;
  }

  return (
    <div className="space-y-4">
      <div className="sticky top-14 z-10 flex flex-wrap items-center gap-3 rounded-xl border bg-card/95 px-4 py-3 shadow-(--shadow-card) backdrop-blur">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            aria-label={t("print.selectAll")}
            checked={allSelected}
            onCheckedChange={(v) => setSelected(v === true ? new Set(allLines.map((l) => l.transactionId)) : new Set())}
          />
          {t("print.selectAll")}
        </label>
        <p className="text-sm text-muted-foreground">
          {selected.size > 0 ? t("print.selected", { count: selected.size }) : t("print.summary", { lines: allLines.length, orders: groups.length, qty: totalQty })}
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href={listHref} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="print-list-link">
            <ListChecks className="size-4" />
            {t("print.list.button")}
          </Link>
          <Button size="sm" onClick={download} disabled={progress !== null} data-testid="print-zip">
            {progress ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            {progress ? t("print.zip.preparing", { done: progress.done, total: progress.total }) : t("print.zip.button")}
          </Button>
        </div>
      </div>

      {groups.map((g) => (
        <section key={g.receiptId} className="overflow-hidden rounded-xl border bg-card shadow-(--shadow-card)" data-testid={`print-order-${g.receiptId}`}>
          <header className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-4 py-2 text-sm">
            <a
              href={`https://www.etsy.com/your/orders/sold?order_id=${encodeURIComponent(g.receiptId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium tabular-nums hover:underline"
            >
              {t("print.order", { id: g.receiptId })}
              <ExternalLink className="size-3" aria-hidden />
            </a>
            <span className="text-muted-foreground">{dateFmt.format(new Date(g.createdAt))}</span>
            <ShipByBadge shipBy={g.shipBy} nowMs={nowMs} className="ml-auto" />
          </header>
          <ul className="divide-y">
            {g.lines.map((l) => {
              const front = l.files[0] ?? null;
              return (
                <li key={l.transactionId} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", l.printed && "text-muted-foreground")} data-testid={`print-line-${l.transactionId}`}>
                  <Checkbox aria-label={t("print.selectLine")} checked={selected.has(l.transactionId)} onCheckedChange={(v) => toggle(l.transactionId, v === true)} />
                  <DesignThumb fileId={front?.id ?? null} alt={l.skuCode ?? l.sku} />
                  <div className="min-w-40 flex-1 space-y-0.5 text-sm">
                    <p className="font-medium">
                      {l.skuCode ?? (l.sku || "—")}
                      {l.designNumber != null && <span className="font-normal text-muted-foreground"> · {t("print.design", { n: l.designNumber })}</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("print.line", { n: l.lineNo })}
                      {l.profileName ? ` · ${l.profileName}` : ""}
                      {l.sectionName ? ` · ${l.sectionName}` : ""}
                      {l.files.length === 0 ? ` · ${t("print.noDesign")}` : ` · ${l.files.length}×`}
                    </p>
                    {l.personalization && (
                      <p className="max-w-md text-xs break-words">
                        <span className="text-muted-foreground">{t("print.personalization")}: </span>
                        {l.personalization}
                      </p>
                    )}
                  </div>
                  <div className="min-w-32 text-sm">
                    <p>{l.color ?? "—"}</p>
                    <p className="text-muted-foreground">
                      {l.size ?? "—"} <span className="tabular-nums">{t("print.qty", { count: l.quantity })}</span>
                    </p>
                  </div>
                  <div className="min-w-44 text-sm">
                    {l.blank.ok ? (
                      <>
                        <p className="text-xs text-muted-foreground">{l.blank.productName}</p>
                        <p className="text-xs text-muted-foreground">
                          {l.blank.color} / {l.blank.size}
                        </p>
                        <Badge
                          variant="secondary"
                          className={cn(
                            "tabular-nums",
                            l.blank.stockQty !== null && l.blank.stockQty < 0 && "bg-destructive/10 text-destructive",
                            l.blank.stockQty !== null && l.blank.stockQty >= 0 && l.blank.stockQty <= l.blank.threshold && "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                          )}
                        >
                          {l.blank.stockQty === null ? t("print.blank.noStock") : t("print.blank.left", { count: l.blank.stockQty })}
                        </Badge>
                      </>
                    ) : (
                      <Badge variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-400" title={t(`print.blank.reasons.${l.blank.reason}` as TranslationKey)}>
                        {t("print.blank.unmatched")}
                      </Badge>
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <PrintedCheckbox transactionId={l.transactionId} printed={l.printed} />
                    {t("print.printed")}
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
