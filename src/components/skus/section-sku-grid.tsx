"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { DeleteDialog } from "@/components/trash/delete-dialog";
import { Button } from "@/components/ui/button";
import type { SkuCardDTO } from "@/lib/sections/types";
import { SkuGrid } from "./sku-grid";

/** Bölüm sayfasındaki SKU kartları: seçim kutuları + "Seçilenleri sil" (Silinenler'e taşır). */
export function SectionSkuGrid({ skus, sectionId }: { skus: SkuCardDTO[]; sectionId: string }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const ids = [...selected].filter((id) => skus.some((s) => s.id === id));

  return (
    <div className="space-y-3">
      {ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span className="tabular-nums">{ids.length} SKU seçili</span>
          <Button type="button" variant="destructive" size="sm" onClick={() => setOpen(true)}>
            <Trash2 /> Seçilenleri sil
          </Button>
        </div>
      )}
      <SkuGrid skus={skus} sectionId={sectionId} selection={{ selectedIds: selected, onChange: setSelected }} />
      <DeleteDialog
        target={open ? { kind: "sku", ids, title: `${ids.length} SKU silinsin mi?` } : null}
        onClose={() => setOpen(false)}
        onDeleted={() => setSelected(new Set())}
      />
    </div>
  );
}
