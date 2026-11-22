"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { useT } from "@/lib/i18n/client";
import { setSelection, useListingSelection } from "@/lib/listings/selection-store";

/** Liste gorunumu satir onay kutusu (paylasilan secim). */
export function RowCheck({ id, label }: { id: string; label: string }) {
  const t = useT();
  const [selected] = useListingSelection();
  return (
    <Checkbox
      checked={selected.has(id)}
      onCheckedChange={(v) =>
        setSelection((prev) => {
          const next = new Set(prev);
          if (v === true) next.add(id);
          else next.delete(id);
          return next;
        })
      }
      aria-label={t("listings.list.selectRow", { title: label })}
    />
  );
}

/** Sayfadaki tum satirlari secer/kaldirir. */
export function HeaderCheck({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const [selected] = useListingSelection();
  const all = ids.length > 0 && ids.every((id) => selected.has(id));
  const some = !all && ids.some((id) => selected.has(id));
  return (
    <Checkbox
      checked={all}
      indeterminate={some}
      onCheckedChange={(v) =>
        setSelection((prev) => {
          const next = new Set(prev);
          for (const id of ids) {
            if (v === true) next.add(id);
            else next.delete(id);
          }
          return next;
        })
      }
      aria-label={t("listings.list.selectAll")}
    />
  );
}
