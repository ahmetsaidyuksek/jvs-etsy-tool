"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { copyProfileAction } from "@/app/(dashboard)/profiles/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n/client";

/**
 * Profili kopyala: "<ad> (kopya)" adıyla tüm profil ayarları kopyalanır (aktiflik kaynakla aynı kalır); ilanlar kopyalanmaz.
 * İsteğe bağlı: boş mockup'lar (baskı kutularıyla) ve sabit medya + Drive dosyaları yeni profilin klasörüne kopyalanır.
 */
export function ProfileCopyDialog({
  profileId,
  profileName,
  open,
  onClose,
  openAfterCopy = false,
}: {
  profileId: string;
  profileName: string;
  open: boolean;
  onClose: () => void;
  /** true = kopyalanan profilin sayfasına git; false = bulunulan sayfayı yenile */
  openAfterCopy?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [withMedia, setWithMedia] = useState(true);
  const [busy, setBusy] = useBusyState(false);

  async function submit() {
    setBusy(true);
    const res = await copyProfileAction(profileId, withMedia);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const parts: string[] = [];
    if (res.copiedMockups > 0) parts.push(t("profiles.copy.partMockups", { count: res.copiedMockups }));
    if (res.copiedPhotos > 0) parts.push(t("profiles.copy.partPhotos", { count: res.copiedPhotos }));
    if (res.copiedVideos > 0) parts.push(t("profiles.copy.partVideos", { count: res.copiedVideos }));
    toast.success(parts.length ? t("profiles.copy.createdWith", { name: res.name, parts: parts.join(", ") }) : t("profiles.copy.created", { name: res.name }));
    if (res.warnings.length > 0) toast.warning(res.warnings.join(" · "), { duration: 15000 });
    onClose();
    if (openAfterCopy) router.push(`/profiles/${res.id}`);
    else router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("profiles.copy.title", { name: profileName })}</DialogTitle>
          <DialogDescription>{t("profiles.copy.description")}</DialogDescription>
        </DialogHeader>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={withMedia} disabled={busy} onChange={(e) => setWithMedia(e.target.checked)} />
          <span>
            {t("profiles.copy.withMedia")}
            <span className="block text-xs text-muted-foreground">{t("profiles.copy.withMediaHint")}</span>
          </span>
        </label>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("profiles.copy.cancel")}
          </Button>
          <Button type="button" onClick={() => void submit()} busy={busy} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} {t("profiles.copy.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
