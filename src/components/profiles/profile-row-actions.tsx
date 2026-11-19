"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/trash/delete-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { duplicateProfileAction } from "@/app/(dashboard)/profiles/actions";

export function ProfileRowActions({ id, name }: { id: string; name: string; listingCount?: number }) {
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

      <DeleteDialog
        target={deleteOpen ? { kind: "profile", ids: [id], title: `"${name}" profili silinsin mi?` } : null}
        onClose={() => setDeleteOpen(false)}
      />
    </>
  );
}
