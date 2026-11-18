"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { syncAllListingsAction } from "@/app/(dashboard)/listings/actions";
import type { SyncSummary } from "@/lib/sync/sync-all";

/** "Tum listeleri senkron et": Etsy'den yalniz okur; sonucu bir pencerede gosterir. */
export function SyncAllButton({ connected }: { connected: boolean }) {
  const [pending, startTransition] = useTransition();
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [open, setOpen] = useState(false);
  const busy = useRef(false);

  function run() {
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
      } finally {
        busy.current = false;
      }
    });
  }

  const rows: [string, number][] = summary
    ? [
        ["Yeni içe aktarılan", summary.created],
        ["Güncellenen (içe aktarılan)", summary.updated],
        ["Uygulama ilanı: yalnızca durum yenilendi", summary.appStatusUpdated],
        ["Değişmeyen", summary.unchanged],
        ["Etsy'de bulunamadı", summary.missing],
      ]
    : [];

  return (
    <>
      <span title={connected ? "Etsy'deki tüm ilanları okuyup yerel kaydı günceller (Etsy'ye yazmaz)" : "Önce Etsy hesabını bağlayın (Ayarlar)"}>
        <Button variant="outline" onClick={run} disabled={pending || !connected}>
          <RefreshCw className={pending ? "animate-spin" : undefined} /> {pending ? "Senkron ediliyor..." : "Tüm listeleri senkron et"}
        </Button>
      </span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Senkron tamamlandı</DialogTitle>
            <DialogDescription>
              Etsy&apos;den yalnızca okundu; Etsy&apos;deki hiçbir ilana yazılmadı.
              {summary ? ` Süre: ${(summary.durationMs / 1000).toFixed(1)} sn.` : ""}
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
                Etsy&apos;de bulunamadı{summary.missing > summary.missingListings.length ? ` (ilk ${summary.missingListings.length})` : ""}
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
            <DialogClose render={<Button />}>Tamam</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
