"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { moveSkuAction, previewMoveSkuAction } from "@/app/(dashboard)/bolumler/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
      toast.warning(`${skuCode} → ${d.newCode} taşındı, ancak Drive güncellemesi tamamlanamadı: ${res.warning} "Drive adlarını güncelle" ile tekrar deneyebilirsiniz.`, {
        duration: 15000,
      });
    } else {
      toast.success(`${skuCode} → ${d.newCode} olarak taşındı.`);
    }
    setOpen(false);
    router.replace(`/bolumler/${d.sectionId}/sku/${d.skuId}`);
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => setOpen(true)}
        title="SKU'yu başka bir bölüme taşı (yeni SKU numarası alır)"
      >
        <ArrowRightLeft /> Başka bölüme taşı
      </Button>
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{skuCode} başka bölüme taşınsın mı?</DialogTitle>
            <DialogDescription>
              Hedef bölümde ilk boş SKU numarası ayrılır; eski bölümdeki numara boşalır ve sonraki yeni SKU&apos;ya verilir. Drive klasörü ve dosyalar yeni koda göre adlandırılır.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Hedef bölüm</span>
              <select className={selectCls} value={targetId} onChange={(e) => void choose(e.target.value)} disabled={moving} aria-label="Hedef bölüm">
                <option value="">Bölüm seçin…</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </label>
            {loading && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Önizleme hazırlanıyor…
              </p>
            )}
            {preview && (
              <ul className="space-y-1.5 rounded-lg border bg-muted/30 p-3" data-testid="move-preview">
                <li>
                  Yeni kod: <span className="font-mono font-medium">{preview.newCode}</span>{" "}
                  <span className="text-xs text-muted-foreground">(tahmini; numara taşıma anında ayrılır) · {preview.targetSectionName}</span>
                </li>
                <li>
                  {preview.fileRenames} dosya yeniden adlandırılacak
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
                <li>{preview.hasDriveFolder ? "Drive klasörü hedef bölümün klasörüne taşınıp yeniden adlandırılacak." : "Bu SKU'nun Drive klasörü yok."}</li>
                <li>
                  {preview.listingsUpdated} uygulama ilanının bölümü güncellenecek
                  {preview.listingsRetitled > 0 && ` (${preview.listingsRetitled} ilanın başlığı yeni koda dönecek)`}
                  {preview.listingsMarkedDirty > 0 && `; Etsy'de yayında olan ${preview.listingsMarkedDirty} ilan "gönderilmeli" olarak işaretlenecek`}.
                </li>
                {preview.listingsResku > 0 && (
                  <li>
                    {preview.listingsResku} ilanın Etsy SKU alanı yeni koda göre güncellenecek
                    {preview.skuSamples.length > 0 && ` (${preview.skuSamples.map((x) => `${x.from} → ${x.to}`).join(", ")})`}.
                  </li>
                )}
                {preview.mockupRenames > 0 && <li>{preview.mockupRenames} üretilmiş mockup dosyasının adı yeni koda göre değişecek (Drive dahil).</li>}
                {preview.importedSkipped > 0 && <li className="text-muted-foreground">{preview.importedSkipped} içeri aktarılmış ilana dokunulmayacak.</li>}
              </ul>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={moving}>
              Vazgeç
            </Button>
            <Button type="button" onClick={() => void confirmMove()} disabled={!preview || loading || moving}>
              {moving && <Loader2 className="animate-spin" />} Taşı
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
