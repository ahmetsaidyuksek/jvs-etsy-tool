"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { copyProfileAction } from "@/app/(dashboard)/profiles/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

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
  const router = useRouter();
  const [withMedia, setWithMedia] = useState(true);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const res = await copyProfileAction(profileId, withMedia);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const parts: string[] = [];
    if (res.copiedMockups > 0) parts.push(`${res.copiedMockups} boş mockup bağlantısı`);
    if (res.copiedPhotos > 0) parts.push(`${res.copiedPhotos} sabit fotoğraf`);
    if (res.copiedVideos > 0) parts.push(`${res.copiedVideos} video`);
    toast.success(`"${res.name}" oluşturuldu${parts.length ? ` (${parts.join(", ")} kopyalandı)` : ""}.`);
    if (res.warnings.length > 0) toast.warning(res.warnings.join(" · "), { duration: 15000 });
    onClose();
    if (openAfterCopy) router.push(`/profiles/${res.id}`);
    else router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>&quot;{profileName}&quot; kopyalansın mı?</DialogTitle>
          <DialogDescription>
            Yeni profil &quot;(kopya)&quot; adıyla oluşur; fiyatlar, renkler, beden/hücre ayarları, Etsy ayarları, kişiselleştirme, etiketler ve notlar kopyalanır. Aktif/pasif durumu
            kaynakla aynı kalır. İlanlar kopyalanmaz.
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={withMedia} disabled={busy} onChange={(e) => setWithMedia(e.target.checked)} />
          <span>
            Boş mockup&apos;ları ve sabit medyayı da kopyala
            <span className="block text-xs text-muted-foreground">
              Sabit fotoğraflar ve video; Drive dosyaları yeni profilin klasörüne kopyalanır (dosya sayısına göre biraz sürebilir). Boş mockup bağlantıları her zaman kopyalanır.
            </span>
          </span>
        </label>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Vazgeç
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Kopyala
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
