"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ColorSwatch } from "@/components/brand/color-swatch";
import { useT } from "@/lib/i18n/client";
import { Input } from "@/components/ui/input";
import { VARIATION_VALUE_MAX } from "@/lib/etsy/limits";
import type { Shade } from "@/lib/variations/types";
import { cn } from "@/lib/utils";
import { FieldError, MoveButtons, splitList } from "./form-parts";
import { MAX_VALUES, addValuesTo, moveRow, removeRow, renameRow, setRowShade, type VState } from "./variation-state";

const lenOf = (s: string) => [...s].length;

export function ShadeToggle({ shade, onChange, label }: { shade: Shade; onChange: (s: Shade) => void; label?: string }) {
  const t = useT();
  return (
    <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label={label ?? t("pvv.shadeLabel")}>
      {(["light", "dark"] as const).map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={shade === s}
          onClick={() => onChange(s)}
          className={cn(
            "rounded-md px-2.5 py-0.5 text-xs font-medium transition-colors",
            shade === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {s === "light" ? t("pvv.shadeLight") : t("pvv.shadeDark")}
        </button>
      ))}
    </div>
  );
}

/**
 * Bir varyasyonun değer düzenleyicisi: düz, sıralı liste (virgülle hızlı ekleme, yeniden adlandırma, sıralama, silme;
 * renk varyasyonunda ton). Etsy'ye değerler bu sırayla, metnin tamamıyla gider.
 */
export function VariationValuesEditor({
  variation,
  onUpdate,
  errorFor,
  idPrefix,
  placeholder,
}: {
  variation: VState;
  /** Varyasyonu işlevsel olarak günceller (kombinasyon ayarları da temizlenir) */
  onUpdate: (fn: (v: VState) => VState) => void;
  /** Satır dizinine (variation.rows) göre hata */
  errorFor: (rowIndex: number) => string | undefined;
  idPrefix: string;
  placeholder: string;
}) {
  const t = useT();
  const rows = variation.rows;
  const [quick, setQuick] = useState("");
  const [addShade, setAddShade] = useState<Shade>("light");
  const [problem, setProblem] = useState<string | null>(null);
  const label = variation.name.trim() || t("pvv.variationFallback");

  /** Listenin sonuna değer(ler) ekler; hata/atlananı bildirir. Eklenebildiyse true. */
  function add(text: string): boolean {
    const labels = splitList(text);
    if (labels.length === 0) return false;
    const res = addValuesTo(variation, labels, addShade, t);
    setProblem(res.error);
    if (res.v === variation) return false;
    onUpdate((v) => addValuesTo(v, labels, addShade, t).v);
    return true;
  }

  return (
    <div className="space-y-3">
      {rows.length === 0 && <p className="text-xs text-muted-foreground">{t("pvv.emptyHint")}</p>}

      <div className="space-y-1.5">
        {rows.map((r, ri) => {
          const full = r.value.trim();
          const tooLong = lenOf(full) > VARIATION_VALUE_MAX;
          const err = errorFor(ri);
          return (
            <div key={r.key} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {variation.isColor && <ColorSwatch name={r.value} />}
                <Input
                  aria-label={t("pvv.valueAria", { name: label })}
                  className="h-8 min-w-40 flex-1"
                  value={r.value}
                  aria-invalid={err || tooLong ? true : undefined}
                  onChange={(e) => onUpdate((v) => renameRow(v, r.key, e.target.value))}
                />
                {variation.isColor && (
                  <ShadeToggle shade={r.shade} onChange={(s) => onUpdate((v) => setRowShade(v, r.key, s))} label={t("pvv.shadeOf", { name: full || t("pvv.colorFallback") })} />
                )}
                <span className={cn("text-xs tabular-nums", tooLong ? "text-destructive" : "text-muted-foreground")}>
                  {lenOf(full)}/{VARIATION_VALUE_MAX}
                </span>
                <div className="ml-auto flex">
                  <MoveButtons index={ri} count={rows.length} onMove={(a, b) => onUpdate((v) => moveRow(v, a, b))} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("pvv.removeValue")} onClick={() => onUpdate((v) => removeRow(v, r.key))}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <FieldError message={err} />
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={`${idPrefix}-add`}
          aria-label={t("pvv.addAria", { name: label })}
          className="h-8 min-w-40 flex-1"
          placeholder={placeholder}
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (add(quick)) setQuick("");
            }
          }}
        />
        {variation.isColor && <ShadeToggle shade={addShade} onChange={setAddShade} label={t("pvv.addShade")} />}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!quick.trim()}
          onClick={() => {
            if (add(quick)) setQuick("");
          }}
        >
          <Plus /> {t("pvv.addValue")}
        </Button>
      </div>

      <FieldError message={problem ?? undefined} />
      <p className="text-xs text-muted-foreground tabular-nums">
        {t("pvv.limits", { max: VARIATION_VALUE_MAX, count: rows.length, limit: MAX_VALUES })}
      </p>
    </div>
  );
}
