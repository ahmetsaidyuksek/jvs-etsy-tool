"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { Link2, Loader2, Lock } from "lucide-react";
import { relinkListingsAction } from "@/app/(dashboard)/listings/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LockGroup } from "@/lib/listing-types";
import { useT } from "@/lib/i18n/client";

/**
 * Elle duzenlendigi icin profil degisikliklerinden korunan gruplar. "Profile geri bagla" kilidi kaldirir
 * ve istenirse profilin guncel degerlerini hemen uygular.
 */
export function ListingLocks({
  listingId,
  locks,
  profileName,
}: {
  listingId: string;
  locks: LockGroup[];
  profileName: string | null;
}) {
  const router = useRouter();
  const t = useT();
  const [group, setGroup] = useState<LockGroup | null>(null);
  const [busy, setBusy] = useBusyState(false);

  if (locks.length === 0) return null;

  async function run(applyNow: boolean) {
    if (!group) return;
    setBusy(true);
    try {
      const res = await relinkListingsAction([listingId], [group], applyNow);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(applyNow ? t("lf.locks.doneApplied") : t("lf.locks.done"));
      setGroup(null);
      router.refresh();
    } catch {
      toast.error(t("lf.locks.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            {t("lf.locks.intro", { profile: profileName ? t("lf.locks.profileNamed", { name: profileName }) : t("lf.locks.profileGeneric") })}
          </p>
          <div className="flex flex-wrap gap-2">
            {locks.map((g) => (
              <div key={g} className="flex items-center gap-2">
                <Badge variant="outline" className="border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400">
                  <Lock className="size-3" /> {g === "pricing" ? t("lf.locks.badgePricing") : t("lf.locks.badgeMedia")}
                </Badge>
                {profileName && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setGroup(g)}>
                    <Link2 /> {t("lf.locks.relink")}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Dialog open={group !== null} onOpenChange={(o) => !o && !busy && setGroup(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("lf.locks.dialogTitle", { group: group === "pricing" ? t("lf.locks.pricing") : t("lf.locks.media") })}</DialogTitle>
            <DialogDescription>
              {t("lf.locks.dialogBody", { follow: group === "pricing" ? t("lf.locks.pricingFollow") : t("lf.locks.mediaFollow") })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setGroup(null)}>
              {t("lf.locks.cancel")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void run(false)}>
              {t("lf.locks.onlyUnlock")}
            </Button>
            <Button busy={busy} disabled={busy} onClick={() => void run(true)}>
              {busy && <Loader2 className="animate-spin" />} {t("lf.locks.relinkApply")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
