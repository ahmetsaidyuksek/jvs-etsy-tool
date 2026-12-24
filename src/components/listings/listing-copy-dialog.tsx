"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { copyListingAction, loadListingCopyTargetsAction } from "@/app/(dashboard)/listings/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { copiesImages, targetPairConflict } from "@/lib/copy/plan";
import { useT } from "@/lib/i18n/client";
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
  const t = useT();
  const [targets, setTargets] = useState<CopyTargetOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [skuId, setSkuId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [busy, setBusy] = useBusyState(false);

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
          t,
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
    toast.success(t("lf.copy.done", { sku: res.sku }));
    if (res.warnings.length > 0) toast.warning(res.warnings.join(" · "), { duration: 12000 });
    onClose();
    if (openAfterCopy) router.push(`/listings/${res.id}`);
    else router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("lf.copy.title", { title: title.length > 60 ? `${title.slice(0, 57)}…` : title })}</DialogTitle>
          <DialogDescription>{t("lf.copy.description")}</DialogDescription>
        </DialogHeader>
        {loadError && <p className="text-sm text-destructive">{loadError}</p>}
        {!targets && !loadError && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {t("lf.copy.loading")}
          </p>
        )}
        {targets && (
          <div className="space-y-3 text-sm">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">{t("lf.copy.targetDesign")}</span>
              <select className={selectCls} value={skuId} onChange={(e) => setSkuId(e.target.value)} disabled={busy} aria-label={t("lf.copy.targetDesignAria")}>
                <option value="">{t("lf.copy.pickDesign")}</option>
                {sections.map((g) => (
                  <optgroup key={g.name} label={g.name}>
                    {g.skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                        {s.id === targets.source.skuId ? t("lf.copy.sameDesignTag") : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">{t("lf.copy.targetProfile")}</span>
              <select className={selectCls} value={profileId} onChange={(e) => setProfileId(e.target.value)} disabled={busy} aria-label={t("lf.copy.targetProfileAria")}>
                <option value="">{t("lf.copy.pickProfile")}</option>
                {targets.profiles.map((p) => {
                  const used = skuId !== "" && taken.has(`${skuId}|${p.id}`);
                  return (
                    <option key={p.id} value={p.id} disabled={used}>
                      {p.name}
                      {p.id === targets.source.profileId ? t("lf.copy.sameProfileTag") : ""}
                      {used ? t("lf.copy.usedTag") : ""}
                      {!p.isActive ? t("lf.copy.inactiveTag") : ""}
                    </option>
                  );
                })}
              </select>
            </label>
            {conflict && <p className="text-xs text-destructive">{conflict}</p>}
            {skuId && (
              <p className="rounded-lg border bg-muted/30 p-2 text-xs text-muted-foreground">
                {sameSku ? t("lf.copy.sameDesignNote") : t("lf.copy.otherDesignNote")}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("lf.copy.cancel")}
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={!canSubmit}>
            {busy && <Loader2 className="animate-spin" />} {t("lf.copy.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
