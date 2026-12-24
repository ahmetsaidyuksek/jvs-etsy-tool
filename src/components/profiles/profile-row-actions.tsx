"use client";

import Link from "@/components/ui/navigation-link";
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
import { useT } from "@/lib/i18n/client";
import { ProfileCopyDialog } from "./profile-copy-dialog";

export function ProfileRowActions({ id, name }: { id: string; name: string; listingCount?: number }) {
  const t = useT();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t("profiles.list.actions")} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem render={<Link href={`/profiles/${id}`} />}>
            <Pencil /> {t("profiles.list.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setCopyOpen(true)}>
            <Copy /> {t("profiles.list.copy")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> {t("profiles.list.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ProfileCopyDialog profileId={id} profileName={name} open={copyOpen} onClose={() => setCopyOpen(false)} />

      <DeleteDialog
        target={deleteOpen ? { kind: "profile", ids: [id], title: t("profiles.list.deleteTitle", { name }) } : null}
        onClose={() => setDeleteOpen(false)}
      />
    </>
  );
}
