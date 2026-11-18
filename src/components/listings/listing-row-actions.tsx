"use client";

import { ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, Eye, MoreHorizontal, Pencil, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  deleteListingAction,
  duplicateListingAction,
  pushListingAction,
} from "@/app/(dashboard)/listings/actions";

export function ListingRowActions({
  id,
  title,
  etsyListingId,
  origin,
}: {
  id: string;
  title: string;
  etsyListingId: string | null;
  /** imported = magazadan iceri aktarildi: Etsy'ye gonderme/Etsy'den silme yok; yalnizca yerel kayit kaldirilir */
  origin: "app" | "imported";
}) {
  const imported = origin === "imported";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [alsoEtsy, setAlsoEtsy] = useState(false);

  function copy() {
    startTransition(async () => {
      const res = await duplicateListingAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("İlan kopyalandı.");
      router.refresh();
    });
  }

  function push() {
    startTransition(async () => {
      const res = await pushListingAction(id);
      if (res.ok) toast.success("İlan Etsy'ye gönderildi.");
      else toast.error(res.error);
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const res = await deleteListingAction(id, { alsoEtsy: !imported && alsoEtsy && Boolean(etsyListingId) });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(imported ? "İlan uygulamadan kaldırıldı (Etsy'deki ilana dokunulmadı)." : "İlan silindi.");
      setDeleteOpen(false);
      setAlsoEtsy(false);
      router.refresh();
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label="İşlemler" disabled={pending} />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem render={<Link href={`/listings/${id}`} />}>
            {imported ? (
              <>
                <Eye /> Görüntüle
              </>
            ) : (
              <>
                <Pencil /> Düzenle
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={copy}>
            <Copy /> Kopyala
          </DropdownMenuItem>
          {!imported && (
            <DropdownMenuItem onClick={push} disabled={!ETSY_WRITES_ENABLED}>
              <Send /> Etsy&apos;ye Gönder{!ETSY_WRITES_ENABLED && " (kapalı)"}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> {imported ? "Uygulamadan kaldır" : "Sil"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) setAlsoEtsy(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{imported ? "İlan uygulamadan kaldırılsın mı?" : "İlan silinsin mi?"}</DialogTitle>
            <DialogDescription>
              {imported
                ? `"${title}" yalnızca bu uygulamadaki listeden kaldırılacak. Etsy mağazanızdaki ilana HİÇBİR ŞEY olmaz (silinmez, değişmez); istediğinizde "Etsy'den İçe Aktar" ile yeniden getirilebilir.`
                : `"${title}" yerel listenizden silinecek. Bu işlem geri alınamaz.`}
            </DialogDescription>
          </DialogHeader>
          {!imported && etsyListingId && ETSY_WRITES_ENABLED && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={alsoEtsy} onCheckedChange={(c) => setAlsoEtsy(c === true)} />
              Etsy&apos;den de sil
            </label>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>İptal</DialogClose>
            <Button variant="destructive" onClick={remove} disabled={pending}>
              <Trash2 /> {pending ? "Siliniyor..." : imported ? "Uygulamadan kaldır" : "Sil"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
