"use client";

import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { moveSkuAction, previewMoveSkuAction } from "@/app/(dashboard)/sections/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n/client";
import type { MovePreview } from "@/lib/uploads/sku-edit";

export type MoveSection = { id: string; name: string; code: string };

const selectCls =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30";

/** SKU'yu başka bölüme taşıma: hedef seç -> önizleme (yeni kod, dosya adları, ilanlar) -> onayla. */
export function MoveSkuDialog({
  skuId,
  skuCode,
  sections,
  disabled,
  onBusy,
}: {
  skuId: string;
  skuCode: string;
  sections: MoveSection[];
  disabled: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const router = useRouter();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [preview, setPreview] = useState<MovePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [moving, setMoving] = useState(false);

  function close() {
    if (moving) return;
    setOpen(false);
    setTargetId("");
    setPreview(null);
  }

  async function choose(id: string) {
    setTargetId(id);
    setPreview(null);
    if (!id) return;
    setLoading(true);
    const res = await previewMoveSkuAction(skuId, id);
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setPreview(res.data ?? null);
  }

  async function confirmMove() {
    if (!targetId || !preview) return;
    setMoving(true);
    onBusy(true);
    const res = await moveSkuAction(skuId, targetId);
    setMoving(false);
    onBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const d = res.data!;
    if (res.warning) {
      toast.warning(t("skus.move.warnMoved", { from: skuCode, to: d.newCode, warning: res.warning }), {
        duration: 15000,
      });
    } else {
      toast.success(t("skus.move.moved", { from: skuCode, to: d.newCode }));
    }
    setOpen(false);
    router.replace(`/sections/${d.sectionId}/sku/${d.skuId}`);
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => setOpen(true)}
        title={t("skus.move.buttonTitle")}
      >
        <ArrowRightLeft /> {t("skus.move.button")}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("skus.move.title", { code: skuCode })}</DialogTitle>
            <DialogDescription>
              {t("skus.move.description")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">{t("skus.move.target")}</span>
              <select className={selectCls} value={targetId} onChange={(e) => void choose(e.target.value)} disabled={moving} aria-label={t("skus.move.target")}>
                <option value="">{t("skus.move.choose")}</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </label>
            {loading && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> {t("skus.move.preparing")}
              </p>
            )}
            {preview && (
              <ul className="space-y-1.5 rounded-lg border bg-muted/30 p-3" data-testid="move-preview">
                <li>
                  {t("skus.move.newCode")} <span className="font-mono font-medium">{preview.newCode}</span>{" "}
                  <span className="text-xs text-muted-foreground">{t("skus.move.newCodeNote", { section: preview.targetSectionName })}</span>
                </li>
                <li>
                  {t("skus.move.renames", { count: preview.fileRenames })}
                  {preview.renameSamples.length > 0 && (
                    <ul className="mt-1 space-y-0.5 font-mono text-xs text-muted-foreground">
                      {preview.renameSamples.map((r) => (
                        <li key={r.from} className="truncate" title={`${r.from} → ${r.to}`}>
                          {r.from} → {r.to}
                        </li>
                      ))}
                      {preview.fileRenames > preview.renameSamples.length && <li>…</li>}
                    </ul>
                  )}
                </li>
                <li>{preview.hasDriveFolder ? t("skus.move.driveFolder") : t("skus.move.noDriveFolder")}</li>
                <li>
                  {t("skus.move.listingsUpdated", { count: preview.listingsUpdated })}
                  {preview.listingsRetitled > 0 && t("skus.move.listingsRetitled", { count: preview.listingsRetitled })}
                  {preview.listingsMarkedDirty > 0 && t("skus.move.listingsDirty", { count: preview.listingsMarkedDirty })}.
                </li>
                {preview.listingsResku > 0 && (
                  <li>
                    {t("skus.move.listingsResku", { count: preview.listingsResku })}
                    {preview.skuSamples.length > 0 && ` (${preview.skuSamples.map((x) => `${x.from} → ${x.to}`).join(", ")})`}.
                  </li>
                )}
                {preview.mockupRenames > 0 && <li>{t("skus.move.mockupRenames", { count: preview.mockupRenames })}</li>}
                {preview.importedSkipped > 0 && <li className="text-muted-foreground">{t("skus.move.importedSkipped", { count: preview.importedSkipped })}</li>}
              </ul>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={moving}>
              {t("skus.move.cancel")}
            </Button>
            <Button type="button" onClick={() => void confirmMove()} disabled={!preview || loading || moving}>
              {moving && <Loader2 className="animate-spin" />} {t("skus.move.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
