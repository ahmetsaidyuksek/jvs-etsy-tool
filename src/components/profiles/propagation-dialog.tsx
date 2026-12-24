"use client";

import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { syncStatusLabelT } from "@/lib/etsy/options";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";
import type { PropagationPreview } from "@/lib/profiles/propagate-service";

/** "fiyatlar (3 ilan), sabit görseller (2 ilan)" biçiminde, yalnızca sıfırdan büyük kalemler. */
function changeSummary(s: PropagationPreview["summary"], t: TFunction): string {
  const parts: string[] = [];
  if (s.priceListings > 0) parts.push(t("pprop.sumPrices", { count: s.priceListings }));
  if (s.variationListings > 0) parts.push(t("pprop.sumVariations", { count: s.variationListings }));
  if (s.mediaListings > 0) parts.push(t("pprop.sumMedia", { count: s.mediaListings }));
  return parts.join(", ");
}

export function PropagationSummaryText({ preview }: { preview: PropagationPreview }) {
  const t = useT();
  const s = preview.summary;
  const changes = changeSummary(s, t);
  return (
    <>
      {t("pprop.linked", { count: s.linked })} {changes ? t("pprop.willChange", { changes }) : t("pprop.nothingToChange")}
      {s.lockedSkipped > 0 && <> {t("pprop.lockedSkipped", { count: s.lockedSkipped })}</>}
      {s.blocked > 0 && <> {t("pprop.blocked", { count: s.blocked })}</>}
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
  const t = useT();
  const lockLabel = (g: "pricing" | "media") => t(`etsyOpts.lock.${g}`);
  const canApply = (preview?.summary.affected ?? 0) > 0;
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mode === "save" ? t("pprop.titleSave") : t("pprop.titleApply")}</DialogTitle>
          <DialogDescription>
            {preview ? <PropagationSummaryText preview={preview} /> : t("pprop.preparing")} {t("pprop.notSent")}
          </DialogDescription>
        </DialogHeader>

        {preview && preview.items.length > 0 && (
          <ul className="space-y-1.5" data-testid="propagation-items">
            {preview.items.map((item) => (
              <li key={item.listingId} className="rounded-md border">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
                    <span className="font-medium">{item.label}</span>
                    <span className="text-xs text-muted-foreground">{syncStatusLabelT(t, item.syncStatus)}</span>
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
                        <Lock className="size-3" /> {t("pprop.skipLabel", { label: lockLabel(c.group) })}
                      </span>
                    ))}
                    {item.blocked.length > 0 && (
                      <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">{t("pprop.cannotApply")}</span>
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
                        <p className="font-medium">{t("pprop.skipHeading", { label: lockLabel(c.group) })}</p>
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
            {mode === "save" ? t("pprop.cancel") : t("pprop.close")}
          </Button>
          {mode === "save" && onSaveOnly && (
            <Button variant="outline" disabled={busy} onClick={onSaveOnly}>
              {t("pprop.saveOnly")}
            </Button>
          )}
          <Button busy={busy} disabled={busy || !preview || (mode === "apply" && !canApply)} onClick={onApply}>
            {busy && <Loader2 className="animate-spin" />} {t("pprop.apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
