"use client";

// "Varyasyonlar ve kombinasyonlar" kartı: genel (1-3) varyasyon panelleri + fiyat/maliyet/kombinasyon paneli.
import type { ReactNode } from "react";
import { Info, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    if (Object.keys(form.combos).length > 0 && !window.confirm("Yeni varyasyon eklenince mevcut kombinasyon ayarları (kapalı kombinasyonlar, özel fiyatlar) sıfırlanır. Devam edilsin mi?")) {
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
      const msg = `"${v.name.trim() || "Varyasyon"}" varyasyonu${n > 0 ? ` ve ${n} değeri` : ""} silinsin mi? Kombinasyon ayarları (kapalı kombinasyonlar, özel fiyatlar) sıfırlanır.`;
      if (!window.confirm(msg)) return;
    }
    onForm((f) => removeVariation(f, i));
  }

  const modeLabel = (() => {
    const k = priceModeIndex(form.mode);
    if (form.mode === "none") return "tek fiyat";
    if (form.mode === "all") return "kombinasyon başına fiyat";
    return `${form.vars[k ?? 0]?.name.trim() || "varyasyon"} bazında fiyat`;
  })();

  return (
    <Section
      id="varyasyonlar"
      title="Varyasyonlar ve kombinasyonlar"
      description={
        listing
          ? "En fazla 3 varyasyon (ör. Size, Color, Style); her biri kendi değerlerini taşır. Fiyat ve kombinasyon açık/kapalı durumu aşağıdaki son bölümde. Başlığa tıklayarak bölümleri açıp kapatabilirsiniz."
          : "En fazla 3 varyasyon (ör. Size, Color, Style); her biri kendi değerlerini taşır. Fiyat, maliyet ve kombinasyon açık/kapalı durumu aşağıdaki son bölümde. Başlığa tıklayarak bölümleri açıp kapatabilirsiniz."
      }
      actions={
        readOnly ? undefined : (
        <>
          <Button type="button" variant="outline" size="sm" onClick={() => panels.setAll(true)}>
            Hepsini aç
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => panels.setAll(false)}>
            Hepsini kapat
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
        const title = `Varyasyon ${i + 1} · ${v.name.trim() || "(adsız)"}`;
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
                <span>{nValues} değer</span>
                {v.isColor && <Badge variant="secondary">renk</Badge>}
              </>
            }
            actions={
              <div className="flex items-center">
                <MoveButtons index={i} count={form.vars.length} onMove={(a, b) => onForm((f) => moveVariation(f, a, b))} />
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`${v.name.trim() || "Varyasyon"} varyasyonunu sil`} onClick={() => onRemove(i)}>
                  <Trash2 />
                </Button>
              </div>
            }
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor={`vname-${v.key}`}>Varyasyon adı (Etsy özellik adı)</Label>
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
                  aria-label="Bu bir renk varyasyonu"
                />
                Bu bir renk varyasyonu (açık/koyu)
              </label>
              {otherColor && (
                <p className="text-xs text-muted-foreground">
                  &quot;{form.vars[colorIdx].name.trim() || "Diğer varyasyon"}&quot; zaten renk varyasyonu; en fazla bir varyasyon renk olabilir.
                </p>
              )}
              {v.isColor && (
                <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" />
                  <span>
                    Açık renkli mürekkeple basılan tasarımlar yalnızca <strong>koyu</strong> kıyafetlere, koyu mürekkepli tasarımlar yalnızca{" "}
                    <strong>açık</strong> kıyafetlere basılır. Tasarım &quot;her ikisi&quot; ise tüm renkler kullanılır. Boş mockup&apos;lar da bu
                    varyasyonun renklerine bağlanır.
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
            <Plus /> Varyasyon ekle
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {form.vars.length}/{MAX_VARIATIONS} varyasyon
          </span>
          {form.vars.length === 0 && (
            <span className="text-xs text-muted-foreground">
              Varyasyonsuz ilan Etsy&apos;de tek üründür; bedenli/renkli ürün için varyasyon ekleyin.
            </span>
          )}
        </div>
      )}
      </div>
      {atMax && (
        <p className="text-xs text-muted-foreground">
          {MAX_VARIATIONS}/{MAX_VARIATIONS} varyasyon — Etsy en fazla {MAX_VARIATIONS} varyasyon özelliğine izin verir.
        </p>
      )}

      <CollapsiblePanel
        id="fiyat"
        title="Fiyat, maliyet ve kombinasyonlar"
        open={panels.open.pricing || pricingError}
        onToggle={() => panels.toggle("pricing")}
        hasError={pricingError}
        summary={
          stats.total > 0 ? `${stats.enabled}/${stats.total} kombinasyon açık · ${modeLabel}` : `kombinasyon yok · ${modeLabel}`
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
      {counts.map((c, i) => `${c} ${names[i]}`).join(" × ")} = <strong>{stats.total}</strong> ürün / en fazla {stats.cap}
      {form.vars.length >= 3 && stats.cap === 400 && " (fiyat tüm kombinasyonlara göre olduğu için; tek varyasyona göre ya da değişmez ise 2500)"}
      {over && ` — Etsy sınırı aşıldı, kayıt engellenir. ${stats.total - stats.cap} ürün fazla.`}
      {stats.noneEnabled && " — En az bir kombinasyon etkin olmalı."}
    </p>
  );
}
