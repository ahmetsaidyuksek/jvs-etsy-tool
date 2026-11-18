"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Link2, Loader2, Lock } from "lucide-react";
import { relinkListingsAction } from "@/app/(dashboard)/listings/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LockGroup } from "@/lib/listing-types";
import { LOCK_LABELS } from "@/lib/profiles/propagate";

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
  const [group, setGroup] = useState<LockGroup | null>(null);
  const [busy, setBusy] = useState(false);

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
      toast.success(applyNow ? "Profile geri bağlandı ve profil değerleri uygulandı." : "Profile geri bağlandı.");
      setGroup(null);
      router.refresh();
    } catch {
      toast.error("Profile geri bağlanamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            {profileName ? `“${profileName}” profili` : "Profil"} değiştiğinde bu gruplar güncellenmez:
          </p>
          <div className="flex flex-wrap gap-2">
            {locks.map((g) => (
              <div key={g} className="flex items-center gap-2">
                <Badge variant="outline" className="border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400">
                  <Lock className="size-3" /> {LOCK_LABELS[g]}
                </Badge>
                {profileName && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setGroup(g)}>
                    <Link2 /> Profile geri bağla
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
            <DialogTitle>{group === "pricing" ? "Fiyatlar" : "Görseller"} profile geri bağlansın mı?</DialogTitle>
            <DialogDescription>
              Kilit kaldırılır; bu ilan bundan sonra profildeki {group === "pricing" ? "fiyat ve beden/renk" : "sabit görsel ve video"}{" "}
              değişikliklerini izler. Profilin güncel değerleri şimdi uygulanırsa elle yaptığınız düzenleme üzerine yazılır.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setGroup(null)}>
              Vazgeç
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void run(false)}>
              Sadece kilidi kaldır
            </Button>
            <Button disabled={busy} onClick={() => void run(true)}>
              {busy && <Loader2 className="animate-spin" />} Geri bağla ve uygula
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
