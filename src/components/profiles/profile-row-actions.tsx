"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { deleteProfileAction, duplicateProfileAction } from "@/app/(dashboard)/profiles/actions";

export function ProfileRowActions({ id, name, listingCount }: { id: string; name: string; listingCount: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);

  function copy() {
    startTransition(async () => {
      const res = await duplicateProfileAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Profil kopyalandı.");
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const res = await deleteProfileAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Profil silindi.");
      setDeleteOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="İşlemler" disabled={pending} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem render={<Link href={`/profiles/${id}`} />}>
            <Pencil /> Düzenle
          </DropdownMenuItem>
          <DropdownMenuItem onClick={copy}>
            <Copy /> Kopyala
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> Sil
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Profil silinsin mi?</DialogTitle>
            <DialogDescription>
              &quot;{name}&quot; profili silinecek. Bu profille oluşturulmuş
              {listingCount > 0 ? ` ${listingCount}` : ""} ilan silinmez, yalnızca profil bağlantısı kaldırılır. Bu işlem
              geri alınamaz.
            </DialogDescription>
          </DialogHeader>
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
