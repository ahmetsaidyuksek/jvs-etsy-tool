"use client";

import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SYNC_STATUS_LABELS } from "@/lib/etsy/options";
import { LOCK_LABELS } from "@/lib/profiles/propagate";
import type { PropagationPreview } from "@/lib/profiles/propagate-service";

/** "fiyatlar (3 ilan), sabit görseller (2 ilan)" biçiminde, yalnızca sıfırdan büyük kalemler. */
function changeSummary(s: PropagationPreview["summary"]): string {
  const parts: string[] = [];
  if (s.priceListings > 0) parts.push(`fiyatlar (${s.priceListings} ilan)`);
  if (s.variationListings > 0) parts.push(`beden/renk (${s.variationListings} ilan)`);
  if (s.mediaListings > 0) parts.push(`sabit görseller (${s.mediaListings} ilan)`);
  return parts.join(", ");
}

export function PropagationSummaryText({ preview }: { preview: PropagationPreview }) {
  const s = preview.summary;
  const changes = changeSummary(s);
  return (
    <>
      {s.linked} ilan bu profile bağlı. {changes ? <>Değişecek: {changes}.</> : "Değişecek bir şey yok."}
      {s.lockedSkipped > 0 && <> Kilitli olduğu için atlanacak: {s.lockedSkipped} ilan.</>}
      {s.blocked > 0 && <> Uygulanamayacak: {s.blocked} ilan.</>}
    </>
  );
}

/**
 * Profil -> ilan yayilimi onizlemesi. `mode="save"`: profil formu kaydedilirken (Uygula / Sadece profili kaydet);
 * `mode="apply"`: kaydedilmis profil ile bagli ilanlar arasindaki fark (Uygula).
 */
export function PropagationDialog({
  open,
  onOpenChange,
  preview,
  mode,
  busy,
  onApply,
  onSaveOnly,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: PropagationPreview | null;
  mode: "save" | "apply";
  busy: boolean;
  onApply: () => void;
  onSaveOnly?: () => void;
}) {
  const canApply = (preview?.summary.affected ?? 0) > 0;
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mode === "save" ? "Bağlı ilanlar güncellensin mi?" : "Profil değişikliklerini ilanlara uygula"}</DialogTitle>
          <DialogDescription>
            {preview ? <PropagationSummaryText preview={preview} /> : "Önizleme hazırlanıyor…"} Etsy&apos;ye hiçbir şey gönderilmez;
            Etsy&apos;ye gönderilmiş ilanlar &quot;Değişti&quot; durumuna geçer.
          </DialogDescription>
        </DialogHeader>

        {preview && preview.items.length > 0 && (
          <ul className="space-y-1.5" data-testid="propagation-items">
            {preview.items.map((item) => (
              <li key={item.listingId} className="rounded-md border">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
                    <span className="font-medium">{item.label}</span>
                    <span className="text-xs text-muted-foreground">{SYNC_STATUS_LABELS[item.syncStatus]}</span>
                    {item.changes.map((c) => (
                      <span key={c.group} className="rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">
                        {c.label}
                      </span>
                    ))}
                    {item.locked.map((c) => (
                      <span
                        key={c.group}
                        className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-700 dark:text-amber-400"
                      >
                        <Lock className="size-3" /> {LOCK_LABELS[c.group]} · atlanacak
                      </span>
                    ))}
                    {item.blocked.length > 0 && (
                      <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">uygulanamaz</span>
                    )}
                  </summary>
                  <div className="space-y-2 border-t px-3 py-2 text-xs">
                    {item.changes.map((c) => (
                      <div key={c.group}>
                        <p className="font-medium">{c.label}</p>
                        <ul className="list-disc pl-5 text-muted-foreground">
                          {c.lines.map((l, i) => (
                            <li key={i}>{l}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    {item.locked.map((c) => (
                      <div key={c.group}>
                        <p className="font-medium">{LOCK_LABELS[c.group]} (atlanacak)</p>
                        <ul className="list-disc pl-5 text-muted-foreground">
                          {c.lines.map((l, i) => (
                            <li key={i}>{l}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    {item.blocked.map((b) => (
                      <p key={b} className="text-destructive">
                        {b}
                      </p>
                    ))}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {mode === "save" ? "Vazgeç" : "Kapat"}
          </Button>
          {mode === "save" && onSaveOnly && (
            <Button variant="outline" disabled={busy} onClick={onSaveOnly}>
              Sadece profili kaydet
            </Button>
          )}
          <Button disabled={busy || !preview || (mode === "apply" && !canApply)} onClick={onApply}>
            {busy && <Loader2 className="animate-spin" />} Uygula
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
