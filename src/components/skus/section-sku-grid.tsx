"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { DeleteDialog } from "@/components/trash/delete-dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import type { SkuCardDTO } from "@/lib/sections/types";
import { SkuGrid } from "./sku-grid";

/** Bölüm sayfasındaki SKU kartları: seçim kutuları + "Delete selected" (Silinenler'e taşır). */
export function SectionSkuGrid({ skus, sectionId }: { skus: SkuCardDTO[]; sectionId: string }) {
  const t = useT();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const ids = [...selected].filter((id) => skus.some((s) => s.id === id));

  return (
    <div className="space-y-3">
      {ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span className="tabular-nums">{t("skus.grid.selectedSkus", { count: ids.length })}</span>
          <Button type="button" variant="destructive" size="sm" onClick={() => setOpen(true)}>
            <Trash2 /> {t("skus.grid.deleteSelected")}
          </Button>
        </div>
      )}
      <SkuGrid skus={skus} sectionId={sectionId} selection={{ selectedIds: selected, onChange: setSelected }} />
      <DeleteDialog
        target={open ? { kind: "sku", ids, title: t("skus.grid.deleteTitle", { count: ids.length }) } : null}
        onClose={() => setOpen(false)}
        onDeleted={() => setSelected(new Set())}
      />
    </div>
  );
}
