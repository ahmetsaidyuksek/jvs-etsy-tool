"use client";

// "Varyasyonlar ve kombinasyonlar" kartı: genel (1-3) varyasyon panelleri + fiyat/maliyet/kombinasyon paneli.
import type { ReactNode } from "react";
import { Info, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { VARIATION_VALUE_MAX } from "@/lib/etsy/limits";
import { priceModeIndex } from "@/lib/variations/model";
import { MAX_VARIATIONS } from "@/lib/variations/types";
import { cn } from "@/lib/utils";
import { CollapsiblePanel, FieldError, MoveButtons, Section, usePanelState } from "./form-parts";
import {
  addVariation,
  comboStats,
  moveVariation,
  removeVariation,
  setIsColor,
  updateVariation,
  type VarForm,
} from "./variation-state";
import { VariationPricing, type VariationPricingProps } from "./variation-pricing";
import { VariationValuesEditor } from "./variation-values-editor";

const PANEL_KEYS = ["p0", "p1", "p2", "pricing"] as const;

const PLACEHOLDERS = ["S, M, L, XL, 2XL", "Black, White, Navy", "Front, Back"];

export function VariationsCard({
  form,
  onForm,
  errors,
  pricing,
  listing = false,
  readOnly = false,
  extraPanel,
}: {
  form: VarForm;
  onForm: (fn: (f: VarForm) => VarForm) => void;
  /** zod alan hataları (yol → mesaj) */
  errors: Record<string, string>;
  pricing: Omit<VariationPricingProps, "form" | "onForm" | "listing">;
  /** Ilan modu: renk işareti/mürekkep yok, maliyet/kâr yok, kendi panel tercihi */
  listing?: boolean;
  /** Salt okunur (içe aktarılan ilan): paneller hep açık, düzenleme düğmeleri yok */
  readOnly?: boolean;
  /** Fiyat panelinin altına eklenen ek panel (ör. değer başına adet/SKU) */
  extraPanel?: ReactNode;
}) {
  const t = useT();
  const panelsState = usePanelState(listing ? "listing-variation-panels-v1" : "profile-variation-panels-v2", PANEL_KEYS, [...PANEL_KEYS]);
  const panels = readOnly
    ? { ...panelsState, open: { p0: true, p1: true, p2: true, pricing: true } as typeof panelsState.open, toggle: () => {} }
    : panelsState;
  const stats = comboStats(form);
  const atMax = form.vars.length >= MAX_VARIATIONS;
  const colorIdx = form.vars.findIndex((v) => v.isColor);
  const errorIn = (prefix: string) => Object.keys(errors).some((k) => k === prefix || k.startsWith(`${prefix}.`));
  const pricingError = ["price", "baseCost", "buyerShipping"].some((k) => errors[k]) || Boolean(errors.variations) || stats.limitError !== null;

  function onAdd() {
    if (atMax) return;
    if (Object.keys(form.combos).length > 0 && !window.confirm(t("pvar.confirmAdd"))) {
      return;
    }
    const slot = ["p0", "p1", "p2"].find((k) => !form.vars.some((v) => v.key === k));
    onForm((f) => addVariation(f));
    // Yeni panel açık başlar
    if (slot) panels.set(slot as (typeof PANEL_KEYS)[number], true);
  }

  function onRemove(i: number) {
    const v = form.vars[i];
    const n = v.rows.length;
    if (n > 0 || Object.keys(form.combos).length > 0) {
      const name = v.name.trim() || t("pvar.variationFallback");
      const msg = n > 0 ? t("pvar.confirmRemoveWithValues", { name, count: n }) : t("pvar.confirmRemove", { name });
      if (!window.confirm(msg)) return;
    }
    onForm((f) => removeVariation(f, i));
  }

  const modeLabel = (() => {
    const k = priceModeIndex(form.mode);
    if (form.mode === "none") return t("pvar.modeNone");
    if (form.mode === "all") return t("pvar.modeAll");
    return t("pvar.modeOne", { name: form.vars[k ?? 0]?.name.trim() || t("pvar.modeOneFallback") });
  })();

  return (
    <Section
      id="varyasyonlar"
      title={t("pvar.title")}
      description={
        listing ? t("pvar.descListing") : t("pvar.descProfile")
      }
      actions={
        readOnly ? undefined : (
        <>
          <Button type="button" variant="outline" size="sm" onClick={() => panels.setAll(true)}>
            {t("pvar.openAll")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => panels.setAll(false)}>
            {t("pvar.closeAll")}
          </Button>
        </>
        )
      }
    >
      {/* Varyasyonlar yan yana (değerler en fazla 20 karakter, sütunlar dar kalır); kombinasyon tablosu altta tam genişlikte */}
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="variation-columns">
      {form.vars.map((v, i) => {
        const key = v.key as (typeof PANEL_KEYS)[number];
        const hasError = errorIn(`variations.${i}`);
        const nValues = v.rows.filter((r) => r.value.trim()).length;
        const otherColor = colorIdx >= 0 && colorIdx !== i;
        const title = t("pvar.panelTitle", { n: i + 1, name: v.name.trim() || t("pvar.unnamed") });
        return (
          <CollapsiblePanel
            key={v.key}
            id={`variation-${v.key}`}
            title={title}
            open={panels.open[key] || hasError}
            onToggle={() => panels.toggle(key)}
            hasError={hasError}
            summary={
              <>
                <span>{t("pvar.valuesCount", { count: nValues })}</span>
                {v.isColor && <Badge variant="secondary">{t("pvar.colorBadge")}</Badge>}
              </>
            }
            actions={
              <div className="flex items-center">
                <MoveButtons index={i} count={form.vars.length} onMove={(a, b) => onForm((f) => moveVariation(f, a, b))} />
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t("pvar.removeAria", { name: v.name.trim() || t("pvar.variationFallback") })} onClick={() => onRemove(i)}>
                  <Trash2 />
                </Button>
              </div>
            }
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor={`vname-${v.key}`}>{t("pvar.nameLabel")}</Label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {[...v.name].length}/{VARIATION_VALUE_MAX}
                </span>
              </div>
              <Input
                id={`vname-${v.key}`}
                value={v.name}
                maxLength={VARIATION_VALUE_MAX}
                aria-invalid={errors[`variations.${i}.name`] ? true : undefined}
                onChange={(e) => onForm((f) => updateVariation(f, i, (x) => ({ ...x, name: e.target.value })))}
              />
              <FieldError message={errors[`variations.${i}.name`]} />
            </div>

            {!listing && (
            <div className="space-y-2">
              <label className={cn("flex items-center gap-2 text-sm", otherColor && "opacity-60")}>
                <Checkbox
                  checked={v.isColor}
                  disabled={otherColor}
                  onCheckedChange={(c) => onForm((f) => setIsColor(f, i, c === true))}
                  aria-label={t("pvar.isColorAria")}
                />
                {t("pvar.isColor")}
              </label>
              {otherColor && (
                <p className="text-xs text-muted-foreground">
                  {t("pvar.otherColor", { name: form.vars[colorIdx].name.trim() || t("pvar.otherFallback") })}
                </p>
              )}
              {v.isColor && (
                <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" />
                  <span>
                    {t("pvar.inkA")}
                    <strong>{t("pvar.inkDark")}</strong>
                    {t("pvar.inkB")}
                    <strong>{t("pvar.inkLight")}</strong>
                    {t("pvar.inkC")}
                  </span>
                </p>
              )}
            </div>
            )}

            <VariationValuesEditor
              variation={v}
              idPrefix={`v-${v.key}`}
              placeholder={v.isColor ? "Black, White, Navy" : (PLACEHOLDERS[i] ?? PLACEHOLDERS[0])}
              errorFor={(ri) =>
                errors[`variations.${i}.values.${ri}.value`] ??
                errors[`variations.${i}.values.${ri}.shade`] ??
                errors[`variations.${i}.values.${ri}.price`] ??
                errors[`variations.${i}.values.${ri}.cost`]
              }
              onUpdate={(fn) => onForm((f) => updateVariation(f, i, fn))}
            />
          </CollapsiblePanel>
        );
      })}
      {/* Boş sütun: yeni varyasyon bu sütuna eklenir */}
      {!atMax && (
        <div className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center">
          <Button type="button" variant="outline" onClick={onAdd} data-testid="add-variation">
            <Plus /> {t("pvar.add")}
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {t("pvar.count", { count: form.vars.length, max: MAX_VARIATIONS })}
          </span>
          {form.vars.length === 0 && (
            <span className="text-xs text-muted-foreground">
              {t("pvar.emptyHint")}
            </span>
          )}
        </div>
      )}
      </div>
      {atMax && (
        <p className="text-xs text-muted-foreground">
          {t("pvar.atMax", { max: MAX_VARIATIONS })}
        </p>
      )}

      <CollapsiblePanel
        id="fiyat"
        title={t("pvar.pricingTitle")}
        open={panels.open.pricing || pricingError}
        onToggle={() => panels.toggle("pricing")}
        hasError={pricingError}
        summary={
          stats.total > 0 ? t("pvar.pricingSummary", { enabled: stats.enabled, total: stats.total, mode: modeLabel }) : t("pvar.pricingSummaryNone", { mode: modeLabel })
        }
      >
        <VariationPricing form={form} onForm={onForm} {...pricing} listing={listing} />
      </CollapsiblePanel>

      {extraPanel}

      <ProductBar form={form} />
      <FieldError message={errors.variations} />
    </Section>
  );
}

/** Canlı "Size × Color = N ürün / en fazla cap" sayacı. */
function ProductBar({ form }: { form: VarForm }) {
  const t = useT();
  const stats = comboStats(form);
  const over = stats.limitError !== null;
  const counts = form.vars.map((v) => v.rows.filter((r) => r.value.trim()).length);
  if (form.vars.length === 0) return null;
  const names = form.vars.map((v) => v.name.trim() || "?");
  return (
    <p
      className={cn(
        "rounded-lg border px-3 py-2 text-sm tabular-nums",
        over ? "border-destructive/50 bg-destructive/10 text-destructive" : "bg-muted/40 text-muted-foreground",
      )}
      role={over ? "alert" : undefined}
      data-testid="product-counter"
    >
      {counts.map((c, i) => `${c} ${names[i]}`).join(" × ")} = <strong>{stats.total}</strong> {t("pvar.productsMax", { cap: stats.cap })}
      {form.vars.length >= 3 && stats.cap === 400 && ` (${t("pvar.cap400")})`}
      {over && ` — ${t("pvar.overLimit", { extra: stats.total - stats.cap })}`}
      {stats.noneEnabled && ` — ${t("pvar.noneEnabled")}`}
    </p>
  );
}
