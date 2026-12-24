"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";
import { useT } from "@/lib/i18n/client";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Eye, MoreHorizontal, Pencil, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/trash/delete-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { pushListingAction } from "@/app/(dashboard)/listings/actions";
import { ListingCopyDialog } from "./listing-copy-dialog";

export function ListingRowActions({
  id,
  title,
  origin,
}: {
  id: string;
  title: string;
  etsyListingId?: string | null;
  /** imported = magazadan iceri aktarildi: Etsy'ye gonderme/Etsy'den silme yok; yalnizca yerel kayit kaldirilir */
  origin: "app" | "imported";
}) {
  const t = useT();
  const imported = origin === "imported";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);

  function push() {
    startTransition(async () => {
      const res = await pushListingAction(id);
      if (res.ok) toast.success(t("listings.row.pushed"));
      else toast.error(res.error);
      router.refresh();
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={t("listings.list.actions")} disabled={pending} />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem render={<Link href={`/listings/${id}`} />}>
            {imported ? (
              <>
                <Eye /> {t("listings.row.view")}
              </>
            ) : (
              <>
                <Pencil /> {t("listings.row.edit")}
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setCopyOpen(true)}>
            <Copy /> {t("listings.row.copy")}
          </DropdownMenuItem>
          {!imported && (
            <DropdownMenuItem onClick={push} disabled={!ETSY_WRITES_ENABLED}>
              <Send /> {t("listings.row.push")}{!ETSY_WRITES_ENABLED && ` ${t("listings.row.pushOff")}`}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> {imported ? t("listings.row.remove") : t("listings.row.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ListingCopyDialog listingId={id} title={title} open={copyOpen} onClose={() => setCopyOpen(false)} />

      <DeleteDialog
        target={deleteOpen ? { kind: "listing", ids: [id], title: t(imported ? "listings.row.removeTitle" : "listings.row.deleteTitle", { title }) } : null}
        onClose={() => setDeleteOpen(false)}
      />
    </>
  );
}
