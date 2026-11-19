"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ListingCopyDialog } from "./listing-copy-dialog";

/** İlan sayfası başlığındaki "İlanı kopyala" düğmesi; kopyalanınca yeni ilanın sayfasına gider. İçe aktarılan ilan da kaynak olabilir. */
export function ListingCopyButton({ listingId, title }: { listingId: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Copy /> İlanı kopyala
      </Button>
      <ListingCopyDialog listingId={listingId} title={title} open={open} onClose={() => setOpen(false)} openAfterCopy />
    </>
  );
}
