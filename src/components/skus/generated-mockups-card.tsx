"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { DeleteDialog, type DeleteTarget } from "@/components/trash/delete-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { GeneratedMockupGroup } from "@/lib/repositories/skus";

/** SKU sayfasi: üretilen mockup'lar (profile göre); tek tek veya toplu silinir (ilanlardan da çıkar, Silinenler'e gider). */
export function GeneratedMockupsCard({ groups }: { groups: GeneratedMockupGroup[] }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState<DeleteTarget | null>(null);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  if (total === 0) return null;

  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  return (
    <div className="space-y-3 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-medium">Üretilen mockup&apos;lar</h2>
        <span className="text-xs tabular-nums text-muted-foreground">{total} dosya</span>
        {selected.size > 0 && (
          <>
            <span className="text-sm tabular-nums sm:ml-auto">{selected.size} seçili</span>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setTarget({ kind: "generatedMockup", ids: [...selected], title: `${selected.size} mockup silinsin mi?` })}
            >
              <Trash2 /> Seçilenleri sil
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Seçimi temizle
            </Button>
          </>
        )}
      </div>
      {groups.map((g) => (
        <div key={g.profileId} className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Checkbox
              checked={g.items.every((i) => selected.has(i.id))}
              onCheckedChange={(v) => {
                const next = new Set(selected);
                for (const i of g.items) {
                  if (v === true) next.add(i.id);
                  else next.delete(i.id);
                }
                setSelected(next);
              }}
              aria-label={`${g.profileName} mockup'larının tümünü seç`}
            />
            {g.profileName}
          </div>
          <ul className="grid gap-1 sm:grid-cols-2">
            {g.items.map((i) => (
              <li key={i.id} className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs">
                <Checkbox checked={selected.has(i.id)} onCheckedChange={(v) => toggle(i.id, v === true)} aria-label={`${i.fileName} seç`} />
                <span className="truncate" title={i.fileName}>
                  {i.fileName}
                </span>
                {!i.inListing && <span className="ml-auto shrink-0 text-muted-foreground">ilana seçilmedi</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <DeleteDialog target={target} onClose={() => setTarget(null)} onDeleted={() => setSelected(new Set())} />
    </div>
  );
}
