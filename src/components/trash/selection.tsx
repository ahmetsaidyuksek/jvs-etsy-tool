"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { TrashKind } from "@/lib/trash/model";
import { DeleteDialog } from "./delete-dialog";

type Ctx = {
  selected: ReadonlySet<string>;
  toggle: (id: string, on: boolean) => void;
  setMany: (ids: readonly string[], on: boolean) => void;
};
const SelectionContext = createContext<Ctx | null>(null);

function useSel(): Ctx {
  const c = useContext(SelectionContext);
  if (!c) throw new Error("SelectionProvider eksik");
  return c;
}

/** Sunucuda cizilen tablo/liste satirlarina onay kutusu + "Seçilenleri sil" cubugu ekler. */
export function SelectionProvider({ kind, noun, children }: { kind: TrashKind; noun: string; children: ReactNode }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(false);
  const value = useMemo<Ctx>(
    () => ({
      selected,
      toggle: (id, on) =>
        setSelected((prev) => {
          const next = new Set(prev);
          if (on) next.add(id);
          else next.delete(id);
          return next;
        }),
      setMany: (ids, on) =>
        setSelected((prev) => {
          const next = new Set(prev);
          for (const id of ids) {
            if (on) next.add(id);
            else next.delete(id);
          }
          return next;
        }),
    }),
    [selected],
  );
  const ids = [...selected];
  return (
    <SelectionContext.Provider value={value}>
      {ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span className="tabular-nums">{ids.length} seçili</span>
          <Button type="button" variant="destructive" size="sm" onClick={() => setOpen(true)}>
            <Trash2 /> Seçilenleri sil
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            Seçimi temizle
          </Button>
        </div>
      )}
      {children}
      <DeleteDialog
        target={open ? { kind, ids, title: `${ids.length} ${noun} silinsin mi?` } : null}
        onClose={() => setOpen(false)}
        onDeleted={() => setSelected(new Set())}
      />
    </SelectionContext.Provider>
  );
}

export function RowCheck({ id, label }: { id: string; label: string }) {
  const { selected, toggle } = useSel();
  return <Checkbox checked={selected.has(id)} onCheckedChange={(v) => toggle(id, v === true)} aria-label={`${label} seç`} />;
}

export function HeaderCheck({ ids }: { ids: readonly string[] }) {
  const { selected, setMany } = useSel();
  const all = ids.length > 0 && ids.every((id) => selected.has(id));
  const some = !all && ids.some((id) => selected.has(id));
  return <Checkbox checked={all} indeterminate={some} onCheckedChange={(v) => setMany(ids, v === true)} aria-label="Tümünü seç" />;
}
