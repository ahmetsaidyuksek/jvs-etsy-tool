"use client";

import Link from "next/link";
import { useState } from "react";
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
import { ProfileCopyDialog } from "./profile-copy-dialog";

export function ProfileRowActions({ id, name }: { id: string; name: string; listingCount?: number }) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="İşlemler" />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem render={<Link href={`/profiles/${id}`} />}>
            <Pencil /> Düzenle
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setCopyOpen(true)}>
            <Copy /> Profili kopyala…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> Sil
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ProfileCopyDialog profileId={id} profileName={name} open={copyOpen} onClose={() => setCopyOpen(false)} />

      <DeleteDialog
        target={deleteOpen ? { kind: "profile", ids: [id], title: `"${name}" profili silinsin mi?` } : null}
        onClose={() => setDeleteOpen(false)}
      />
    </>
  );
}
