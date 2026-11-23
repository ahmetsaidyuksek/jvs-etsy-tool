"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { ListingCopyDialog } from "./listing-copy-dialog";

/** İlan sayfası başlığındaki "İlanı kopyala" düğmesi; kopyalanınca yeni ilanın sayfasına gider. İçe aktarılan ilan da kaynak olabilir. */
export function ListingCopyButton({ listingId, title }: { listingId: string; title: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Copy /> {t("lf.copy.button")}
      </Button>
      <ListingCopyDialog listingId={listingId} title={title} open={open} onClose={() => setOpen(false)} openAfterCopy />
    </>
  );
}
