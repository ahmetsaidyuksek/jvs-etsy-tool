"use client";

// "Değer başına adet ve SKU" (isteğe bağlı) paneli: ilanda her varyasyon değeri kendi stok adedi / SKU'sunu taşıyabilir.
// Boş bırakılırsa ilanın adedi / SKU'su geçerlidir. Profil formunda yoktur (profil bunları taşımaz).
import { useState } from "react";
import { CollapsiblePanel } from "@/components/profiles/form-parts";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { SKU_MAX } from "@/lib/etsy/limits";
import { extrasErrors, setExtra, type ListingVarState } from "./listing-variation-state";

export function ListingVariationExtras({ state, onChange }: { state: ListingVarState; onChange: (fn: (s: ListingVarState) => ListingVarState) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const errs = extrasErrors(state);
  const filled = Object.keys(state.extras).length;
  const total = state.form.vars.reduce((n, v) => n + v.rows.filter((r) => r.value.trim()).length, 0);
  if (total === 0) return null;
  return (
    <CollapsiblePanel
      id="variation-extras"
      title={t("lf.variationExtras.title")}
      open={open || Object.keys(errs).length > 0}
      onToggle={() => setOpen((o) => !o)}
      hasError={Object.keys(errs).length > 0}
      summary={filled > 0 ? t("lf.variationExtras.summaryFilled", { count: filled }) : t("lf.variationExtras.summaryEmpty")}
    >
      <p className="text-xs text-muted-foreground">
        {t("lf.variationExtras.help")}
      </p>
      {state.form.vars.map((v) => {
        const rows = v.rows.filter((r) => r.value.trim());
        if (rows.length === 0) return null;
        return (
          <div key={v.key} className="space-y-1.5">
            <p className="text-sm font-medium">{v.name.trim() || t("lf.variationExtras.variation")}</p>
            <div className="grid gap-1.5 md:grid-cols-2">
              {rows.map((r) => {
                const x = state.extras[r.key] ?? { quantity: "", sku: "" };
                return (
                  <div key={r.key} className="flex items-center gap-2 rounded-md border p-1.5">
                    <span className="w-32 shrink-0 truncate text-xs" title={r.value.trim()}>
                      {r.value.trim()}
                    </span>
                    <Input
                      className="h-8 w-20"
                      inputMode="numeric"
                      placeholder={t("lf.variationExtras.qty")}
                      aria-label={t("lf.variationExtras.qtyAria", { value: r.value.trim() })}
                      value={x.quantity}
                      onChange={(e) => onChange((s) => setExtra(s, r.key, { quantity: e.target.value }))}
                    />
                    <Input
                      className="h-8 min-w-0 flex-1"
                      placeholder="SKU"
                      maxLength={SKU_MAX + 5}
                      aria-label={t("lf.variationExtras.skuAria", { value: r.value.trim() })}
                      value={x.sku}
                      onChange={(e) => onChange((s) => setExtra(s, r.key, { sku: e.target.value }))}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {Object.values(errs).map((m) => (
        <p key={m} className="text-xs text-destructive">
          {m}
        </p>
      ))}
    </CollapsiblePanel>
  );
}
