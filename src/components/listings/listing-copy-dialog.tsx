"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { copyListingAction, loadListingCopyTargetsAction } from "@/app/(dashboard)/listings/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { copiesImages, targetPairConflict } from "@/lib/copy/plan";
import type { CopyTargetOptions } from "@/lib/repositories/listing-copy";

const selectCls =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30";

/**
 * İlanı kopyala: hedef tasarım (SKU, herhangi bir bölüm) + profil seçilir. Kopya her zaman yeni bir yerel taslaktır
 * (Etsy'ye gönderilmemiş); görseller yalnızca aynı tasarım seçilirse kopyalanır.
 */
export function ListingCopyDialog(props: {
  listingId: string;
  title: string;
  open: boolean;
  onClose: () => void;
  /** true = kopyanın sayfasına git; false = bulunulan sayfayı yenile */
  openAfterCopy?: boolean;
}) {
  // Gövde yalnızca açıkken bağlanır: her açılışta seçenekler yeniden yüklenir.
  return props.open ? <CopyDialogBody {...props} /> : null;
}

function CopyDialogBody({
  listingId,
  title,
  onClose,
  openAfterCopy = false,
}: {
  listingId: string;
  title: string;
  onClose: () => void;
  openAfterCopy?: boolean;
}) {
  const router = useRouter();
  const [targets, setTargets] = useState<CopyTargetOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [skuId, setSkuId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadListingCopyTargetsAction(listingId).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setLoadError(res.error);
        return;
      }
      setTargets(res.targets);
      setSkuId(res.targets.source.skuId ?? "");
      setProfileId("");
    });
    return () => {
      cancelled = true;
    };
  }, [listingId]);

  const taken = useMemo(() => new Set(targets?.takenPairs ?? []), [targets]);
  const sections = useMemo(() => {
    const map = new Map<string, { name: string; skus: CopyTargetOptions["skus"] }>();
    for (const s of targets?.skus ?? []) {
      const g = map.get(s.sectionId) ?? { name: s.sectionName, skus: [] };
      g.skus.push(s);
      map.set(s.sectionId, g);
    }
    return [...map.values()];
  }, [targets]);

  const conflict =
    skuId && profileId
      ? targetPairConflict(
          { skuId, profileId },
          [...taken].map((k) => {
            const [s, p] = k.split("|");
            return { skuId: s, profileId: p };
          }),
        )
      : null;
  const sameSku = skuId !== "" && copiesImages(targets?.source.skuId ?? null, skuId);
  const canSubmit = Boolean(targets && skuId && profileId && !conflict && !busy);

  async function submit() {
    setBusy(true);
    const res = await copyListingAction(listingId, skuId, profileId);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`İlan kopyalandı (yerel taslak, SKU ${res.sku}).`);
    if (res.warnings.length > 0) toast.warning(res.warnings.join(" · "), { duration: 12000 });
    onClose();
    if (openAfterCopy) router.push(`/listings/${res.id}`);
    else router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>&quot;{title.length > 60 ? `${title.slice(0, 57)}…` : title}&quot; kopyalansın mı?</DialogTitle>
          <DialogDescription>
            Kopya yeni bir yerel taslak olur; Etsy&apos;ye gönderilmez. Başlık, açıklama, etiketler, malzemeler, varyasyonlar, fiyatlar, kişiselleştirme ve Etsy ayarları kopyalanır.
            İlan SKU&apos;su hedefe göre yeniden üretilir; hedef bölüm/tasarım/profil bağları ayarlanır.
          </DialogDescription>
        </DialogHeader>
        {loadError && <p className="text-sm text-destructive">{loadError}</p>}
        {!targets && !loadError && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Seçenekler yükleniyor…
          </p>
        )}
        {targets && (
          <div className="space-y-3 text-sm">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Hedef tasarım (SKU) — aynı tasarım ya da başka bir bölümden herhangi biri</span>
              <select className={selectCls} value={skuId} onChange={(e) => setSkuId(e.target.value)} disabled={busy} aria-label="Hedef tasarım">
                <option value="">Tasarım seçin…</option>
                {sections.map((g) => (
                  <optgroup key={g.name} label={g.name}>
                    {g.skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                        {s.id === targets.source.skuId ? " (bu ilanın tasarımı)" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Hedef profil</span>
              <select className={selectCls} value={profileId} onChange={(e) => setProfileId(e.target.value)} disabled={busy} aria-label="Hedef profil">
                <option value="">Profil seçin…</option>
                {targets.profiles.map((p) => {
                  const used = skuId !== "" && taken.has(`${skuId}|${p.id}`);
                  return (
                    <option key={p.id} value={p.id} disabled={used}>
                      {p.name}
                      {p.id === targets.source.profileId ? " (bu ilanın profili)" : ""}
                      {used ? " — bu tasarımda zaten ilan var" : ""}
                      {!p.isActive ? " (pasif)" : ""}
                    </option>
                  );
                })}
              </select>
            </label>
            {conflict && <p className="text-xs text-destructive">{conflict}</p>}
            {skuId && (
              <p className="rounded-lg border bg-muted/30 p-2 text-xs text-muted-foreground">
                {sameSku
                  ? "Aynı tasarım: mockup/sabit görseller de kopyalanır."
                  : "Farklı tasarım: görseller kopyalanmaz (yayına hazırlık kontrolü uyarır); mockup oluşturup ekleyin."}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Vazgeç
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={!canSubmit}>
            {busy && <Loader2 className="animate-spin" />} Kopyala
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
