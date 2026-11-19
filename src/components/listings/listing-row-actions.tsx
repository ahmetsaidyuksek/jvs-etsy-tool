"use client";

import { ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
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
import {
  duplicateListingAction,
  pushListingAction,
} from "@/app/(dashboard)/listings/actions";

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
  const imported = origin === "imported";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);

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

      <DeleteDialog
        target={deleteOpen ? { kind: "listing", ids: [id], title: imported ? `"${title}" uygulamadan kaldırılsın mı?` : `"${title}" silinsin mi?` } : null}
        onClose={() => setDeleteOpen(false)}
      />
    </>
  );
}
