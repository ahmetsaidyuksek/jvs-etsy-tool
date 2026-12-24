"use client";

import { useEffect, useState } from "react";
import { Loader2, Tags, X } from "lucide-react";
import { loadTaxonomyAction } from "@/app/(dashboard)/catalog/actions";
import { TaxonomyPicker } from "@/components/bulk/taxonomy-picker";
import { Button } from "@/components/ui/button";
import type { TaxonomyOption } from "@/lib/etsy/options";
import { useT } from "@/lib/i18n/client";

// Sayfa basina bir kez yuklenir (Etsy'den yalnizca okuma).
let cache: Promise<TaxonomyOption[]> | null = null;
const loadOnce = () => (cache ??= loadTaxonomyAction().catch(() => []));

/** Kategori yolu (yuklenince); yuklenene kadar #id. */
export function useTaxonomyPath(id: number | null | undefined): string | null {
  const [list, setList] = useState<TaxonomyOption[] | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    void loadOnce().then((l) => alive && setList(l));
    return () => {
      alive = false;
    };
  }, [id]);
  if (!id) return null;
  return list?.find((o) => o.id === id)?.path ?? `#${id}`;
}

/**
 * Etsy kategorisi secimi. `value` bos ise `fallback` (ana turun varsayilani) kullanilir ve oyle gosterilir.
 * "Degistir" listeyi acar; "Varsayilana don" secimi kaldirir.
 */
export function TaxonomyField({ value, fallback, onChange, fallbackLabel }: { value: number | null; fallback?: number | null; onChange: (id: number | null) => void; fallbackLabel?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<TaxonomyOption[] | null>(null);
  const effective = value ?? fallback ?? null;
  const path = useTaxonomyPath(effective);

  function toggle() {
    if (!open && !options) void loadOnce().then(setOptions);
    setOpen((o) => !o);
  }

  return (
    <div className="space-y-2" data-testid="taxonomy-field">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Tags className="size-4 shrink-0 text-muted-foreground" />
        {effective ? <span className="min-w-0 break-words">{path}</span> : <span className="text-muted-foreground">{t("ctlg.tax.none")}</span>}
        {!value && fallback ? <span className="text-xs text-muted-foreground">({fallbackLabel ?? t("ctlg.tax.fromType")})</span> : null}
        <Button type="button" size="sm" variant="outline" onClick={toggle} data-testid="taxonomy-change">
          {open ? t("mlib.colors.cancel") : t("ctlg.tax.change")}
        </Button>
        {value ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>
            <X /> {fallback ? t("ctlg.tax.useDefault") : t("ctlg.tax.clear")}
          </Button>
        ) : null}
      </div>
      {open &&
        (options ? (
          <TaxonomyPicker
            options={options}
            onPick={(id) => {
              onChange(id);
              setOpen(false);
            }}
          />
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {t("ctlg.tax.loading")}
          </p>
        ))}
    </div>
  );
}
