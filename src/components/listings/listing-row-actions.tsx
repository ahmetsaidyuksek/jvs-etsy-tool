"use client";

import { ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, MoreHorizontal, Pencil, Send, Trash2 } from "lucide-react";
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
}: {
  id: string;
  title: string;
  etsyListingId: string | null;
}) {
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
      const res = await deleteListingAction(id, { alsoEtsy: alsoEtsy && Boolean(etsyListingId) });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("İlan silindi.");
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
            <Pencil /> Düzenle
          </DropdownMenuItem>
          <DropdownMenuItem onClick={copy}>
            <Copy /> Kopyala
          </DropdownMenuItem>
          <DropdownMenuItem onClick={push} disabled={!ETSY_WRITES_ENABLED}>
            <Send /> Etsy&apos;ye Gönder{!ETSY_WRITES_ENABLED && " (kapalı)"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> Sil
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
            <DialogTitle>İlan silinsin mi?</DialogTitle>
            <DialogDescription>
              &quot;{title}&quot; yerel listenizden silinecek. Bu işlem geri alınamaz.
            </DialogDescription>
          </DialogHeader>
          {etsyListingId && ETSY_WRITES_ENABLED && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={alsoEtsy} onCheckedChange={(c) => setAlsoEtsy(c === true)} />
              Etsy&apos;den de sil
            </label>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>İptal</DialogClose>
            <Button variant="destructive" onClick={remove} disabled={pending}>
              <Trash2 /> {pending ? "Siliniyor..." : "Sil"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
