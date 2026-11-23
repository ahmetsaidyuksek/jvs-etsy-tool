"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TaxonomyOption } from "@/lib/etsy/options";

const MAX_SHOWN = 80;

/** Aranabilir kategori listesi; secenek yoksa (Etsy baglantisi yok) elle ID girilir. */
export function TaxonomyPicker({
  options,
  onPick,
}: {
  options: TaxonomyOption[];
  onPick: (id: number) => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [manual, setManual] = useState("");

  const matches = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out: TaxonomyOption[] = [];
    for (const o of options) {
      const p = o.path.toLowerCase();
      if (words.every((w) => p.includes(w) || String(o.id) === w)) {
        out.push(o);
        if (out.length >= MAX_SHOWN) break;
      }
    }
    return out;
  }, [options, q]);

  if (options.length === 0) {
    const id = Number(manual);
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{t("lf.taxonomy.loadFailed")}</p>
        <div className="flex gap-2">
          <Input
            inputMode="numeric"
            placeholder="Kategori ID"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
          />
          <Button disabled={!Number.isInteger(id) || id <= 0} onClick={() => onPick(id)}>
            {t("sales.apply")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          className="pl-8"
          placeholder={t("lf.taxonomy.search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
        {matches.length === 0 && <li className="p-3 text-sm text-muted-foreground">{t("lf.taxonomy.noResults")}</li>}
        {matches.map((o) => (
          <li key={o.id}>
            <button
              type="button"
              className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted"
              onClick={() => onPick(o.id)}
            >
              <span className="break-words">{o.path}</span>
              <span className="ml-2 text-xs text-muted-foreground tabular-nums">#{o.id}</span>
            </button>
          </li>
        ))}
      </ul>
      {matches.length >= MAX_SHOWN && (
        <p className="text-xs text-muted-foreground">{t("lf.taxonomy.firstN", { count: MAX_SHOWN })}</p>
      )}
    </div>
  );
}

export function TaxonomyDialog({
  open,
  onOpenChange,
  options,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: TaxonomyOption[];
  onPick: (id: number) => void;
}) {
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("lf.taxonomy.dialogTitle")}</DialogTitle>
          <DialogDescription>{t("lf.taxonomy.dialogDescription")}</DialogDescription>
        </DialogHeader>
        {open && <TaxonomyPicker options={options} onPick={onPick} />}
      </DialogContent>
    </Dialog>
  );
}
