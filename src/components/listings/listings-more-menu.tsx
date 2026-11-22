"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Download, FileSpreadsheet, MoreHorizontal, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { syncAllListingsAction } from "@/app/(dashboard)/listings/actions";
import { downloadListingsExport } from "@/components/bulk/export-client";
import { useT } from "@/lib/i18n/client";
import { buildListingsHref, type ListingsFilters } from "@/lib/listings/filters";
import { useListingSelection } from "@/lib/listings/selection-store";
import type { SyncSummary } from "@/lib/sync/sync-all";
import { confirmDiscardUnsaved } from "./unsaved-guard";

/**
 * Sayfa basligindaki "..." menusu: ikincil islemler. "Tum listeleri senkron et" Etsy'den yalniz okur;
 * ice aktarma tablo gorunumunde acilir (satirlar tabloya kaydedilmemis eklenir).
 */
export function ListingsMoreMenu({ connected, filters }: { connected: boolean; filters: ListingsFilters }) {
  const t = useT();
  const router = useRouter();
  const [selected] = useListingSelection();
  const [pending, startTransition] = useTransition();
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const busy = useRef(false);

  function runSync() {
    if (busy.current) return;
    busy.current = true;
    startTransition(async () => {
      try {
        const res = await syncAllListingsAction();
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setSummary(res.summary);
        setOpen(true);
        router.refresh();
      } finally {
        busy.current = false;
      }
    });
  }

  function openImport() {
    if (!confirmDiscardUnsaved(t)) return;
    // buildListingsHref tablo gorunumunde her zaman "?view=table" icerir
    router.push(`${buildListingsHref(filters, { view: "table" })}&import=1`);
  }

  async function exportExcel() {
    const ids = [...selected];
    setExporting(true);
    try {
      await downloadListingsExport(ids);
    } catch {
      toast.error(t("bulk.exportFailed"));
    } finally {
      setExporting(false);
    }
  }

  const rows: [string, number][] = summary
    ? [
        [t("listings.syncSummary.created"), summary.created],
        [t("listings.syncSummary.updated"), summary.updated],
        [t("listings.syncSummary.appStatus"), summary.appStatusUpdated],
        [t("listings.syncSummary.unchanged"), summary.unchanged],
        [t("listings.syncSummary.missing"), summary.missing],
      ]
    : [];

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label={t("listings.moreActions")} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuItem onClick={runSync} disabled={pending || !connected} title={connected ? t("listings.menu.syncAllTitle") : t("listings.menu.syncAllDisconnected")}>
            <RefreshCw className={pending ? "animate-spin" : undefined} /> {pending ? t("listings.menu.syncing") : t("listings.menu.syncAll")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={openImport}>
            <Upload /> {t("listings.menu.import")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void exportExcel()} disabled={exporting}>
            <Download /> {selected.size > 0 ? t("listings.menu.exportSelected", { count: selected.size }) : t("listings.menu.export")}
          </DropdownMenuItem>
          <DropdownMenuItem render={<a href="/templates/etsy-import-sablonu.xlsx" download />}>
            <FileSpreadsheet /> {t("listings.menu.template")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("listings.syncSummary.doneTitle")}</DialogTitle>
            <DialogDescription>
              {t("listings.syncSummary.doneDescription")}
              {summary ? ` ${t("listings.syncSummary.duration", { seconds: (summary.durationMs / 1000).toFixed(1) })}` : ""}
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1 text-sm">
            {rows.map(([label, n]) => (
              <li key={label} className="flex justify-between gap-4">
                <span>{label}</span>
                <span className="font-medium tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
          {summary && summary.missingListings.length > 0 && (
            <div className="space-y-1">
              <p className="text-sm font-medium">
                {t("listings.syncSummary.missing")}
                {summary.missing > summary.missingListings.length ? ` ${t("listings.syncSummary.firstN", { count: summary.missingListings.length })}` : ""}
              </p>
              <ul className="max-h-48 space-y-1 overflow-auto text-sm">
                {summary.missingListings.map((m) => (
                  <li key={m.id} className="truncate">
                    <Link href={`/listings/${m.id}`} className="text-primary hover:underline" onClick={() => setOpen(false)}>
                      {m.title}
                    </Link>{" "}
                    <span className="text-muted-foreground">#{m.etsyListingId}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DialogFooter>
            <DialogClose render={<Button />}>{t("bulk.ok")}</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
