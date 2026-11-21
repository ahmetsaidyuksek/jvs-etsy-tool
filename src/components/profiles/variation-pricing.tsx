"use client";

// Genel varyasyon fiyat/maliyet/kombinasyon paneli: kip seçici + baz değerler + (kipe göre) değer tablosu + kombinasyon tablosu.
// Kombinasyon tablosu: satırlar = 1. varyasyon (gruplu), sütunlar = 2. varyasyon, 3. varyasyon varsa sekmeler (+ "Tümü").
// Saf sunum: durum yukarıda (VarForm), sunucu çağrısı yok.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PRICE_MAX_USD, PRICE_MIN_USD } from "@/lib/etsy/limits";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { cellProfit } from "@/lib/profiles/matrix";
import { makeResolver } from "@/lib/variations/combos";
import { groupOf, priceModeIndex } from "@/lib/variations/model";
import { cn } from "@/lib/utils";
import { nextEnabled, type ToggleTarget, type TriState } from "@/components/pricing/unified-price-model";
import { PriceField, ToggleBox } from "@/components/pricing/unified-price-parts";
import { FieldError, MoneyInput, SimpleSelect } from "./form-parts";
import { centsOf, dollars, usd } from "./money";
import { ProfitBadge } from "./profit-badge";
import { groupValues } from "./variation-groups";
import {
  baseOf,
  comboIds,
  commonField,
  formToModel,
  groupEffective,
  hiddenOverrideCount,
  modeItems,
  setCombosField,
  setCombosOff,
  setGroupField,
  setRowField,
  triOf,
  updateVariation,
  valueEffective,
  type ComboSel,
  type VarForm,
  type VRow,
  type VState,
} from "./variation-state";

type Field = "price" | "cost";
const named = (v: VState) => v.rows.filter((r) => r.value.trim());
const SINGLE = "__single__";
const ALL_TAB = "__all__";

export type VariationPricingProps = {
  form: VarForm;
  /** Formu işlevsel günceller */
  onForm: (fn: (f: VarForm) => VarForm) => void;
  basePrice: string;
  baseCost: string;
  buyerShipping: string;
  onBasePrice: (v: string) => void;
  onBaseCost: (v: string) => void;
  onBuyerShipping: (v: string) => void;
  feeConfig: Required<EtsyFeeConfig>;
  errors?: Partial<Record<"price" | "baseCost" | "buyerShipping", string>>;
  /** Ilan modu: maliyet, kargo ve kâr gizlenir; yalnızca fiyat ve açık/kapalı */
  listing?: boolean;
};

function modeHelp(form: VarForm): string {
  const k = priceModeIndex(form.mode);
  switch (form.mode) {
    case "none":
      return "Tüm kombinasyonlar aynı fiyat ve maliyeti kullanır.";
    case "all":
      return "Her kombinasyon kendi fiyatını alır. Grup, satır, sütun ve sekme başlıkları kapsamındaki tüm kombinasyonlara toplu fiyat yazar.";
    default:
      return `Fiyat yalnızca "${form.vars[k ?? 0]?.name.trim() || "seçili"}" varyasyonunun değerine (veya grubuna) göre değişir; diğer varyasyonlar fiyatı etkilemez.`;
  }
}

function etsyNote(form: VarForm): string {
  const names = form.vars.map((v, i) => v.name.trim() || `Varyasyon ${i + 1}`);
  const k = priceModeIndex(form.mode);
  switch (form.mode) {
    case "none":
      return "Etsy'de: fiyat varyasyona göre değişmez (tek fiyat).";
    case "all":
      return `Etsy'de: ${names.map((n) => `"Prices vary for each ${n}"`).join(" ve ")} seçilir (her kombinasyon ayrı fiyat).${form.vars.length >= 3 ? " Bu durumda ürün sınırı 400'dür." : ""}`;
    default:
      return `Etsy'de: "Prices vary for each ${names[k ?? 0]}" seçilir.${form.vars.length >= 3 ? " Ürün sınırı 2500." : ""}`;
  }
}

export function VariationPricing(props: VariationPricingProps) {
  const { form, onForm, basePrice, baseCost, buyerShipping, feeConfig, errors = {}, listing = false } = props;
  const hidden = hiddenOverrideCount(form);
  const none = form.mode === "none";
  const base = baseOf(basePrice, baseCost);
  const ship = centsOf(buyerShipping);
  const k = priceModeIndex(form.mode);
  const hasVars = form.vars.length > 0;

  return (
    <div className="space-y-5">
      <div className="space-y-1.5 md:max-w-md">
        <Label htmlFor="priceVaryOn">Fiyat neye göre değişsin</Label>
        <SimpleSelect
          id="priceVaryOn"
          value={form.mode}
          onChange={(m) => onForm((f) => ({ ...f, mode: m as VarForm["mode"] }))}
          items={modeItems(form.vars)}
        />
        <p className="text-xs text-muted-foreground">{modeHelp(form)}</p>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>{etsyNote(form)}{listing ? "" : " Maliyet de aynı kipi izler."}</span>
        </p>
      </div>

      <div className={cn("grid gap-4", !listing && "md:grid-cols-3")}>
        <div className="space-y-1.5">
          <Label htmlFor="pvPrice">
            {listing ? "İlan fiyatı" : none ? "Fiyat" : "Baz fiyat"} (USD, {PRICE_MIN_USD.toFixed(2)} – {PRICE_MAX_USD.toLocaleString("en-US")})
          </Label>
          <MoneyInput id="pvPrice" value={basePrice} onChange={props.onBasePrice} invalid={Boolean(errors.price)} />
          {!none && <p className="text-xs text-muted-foreground">Fiyatı boş olan değer/grup/kombinasyon için.</p>}
          <FieldError message={errors.price} />
        </div>
        {!listing && (
        <div className="space-y-1.5">
          <Label htmlFor="baseCost">{none ? "Maliyet" : "Baz üretim maliyeti"} ($)</Label>
          <MoneyInput id="baseCost" value={baseCost} onChange={props.onBaseCost} invalid={Boolean(errors.baseCost)} />
          {!none && <p className="text-xs text-muted-foreground">Kendi maliyeti olmayanlar için.</p>}
          <FieldError message={errors.baseCost} />
        </div>
        )}
        {!listing && (
        <div className="space-y-1.5">
          <Label htmlFor="buyerShipping">Alıcının ödediği kargo ($)</Label>
          <MoneyInput id="buyerShipping" value={buyerShipping} onChange={props.onBuyerShipping} invalid={Boolean(errors.buyerShipping)} />
          <p className="text-xs text-muted-foreground">Yalnızca ücret/kâr hesabında kullanılır.</p>
          <FieldError message={errors.buyerShipping} />
        </div>
        )}
      </div>

      {!listing && (none || !hasVars) && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Net kâr (Etsy ücretleri düşülmüş):</span>
          <ProfitBadge priceCents={base.priceCents} costCents={base.costCents} shippingCents={ship} feeConfig={feeConfig} />
        </div>
      )}

      {k !== null && form.vars[k] && (
        <div className="space-y-2" data-testid="variation-price-table">
          <p className="text-sm font-medium">&quot;{form.vars[k].name.trim() || "Varyasyon"}&quot; fiyat tablosu</p>
          <VariationValuePriceTable
            variation={form.vars[k]}
            base={base}
            ship={ship}
            feeConfig={feeConfig}
            hideCost={listing}
            onVariation={(fn) => onForm((f) => updateVariation(f, k, fn))}
          />
        </div>
      )}

      {hasVars && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{form.mode === "all" ? "Kombinasyon fiyat tablosu" : "Kombinasyonlar (aç / kapat)"}</p>
          {form.mode !== "all" && (
            <p className="text-xs text-muted-foreground">
              Kapattığınız kombinasyon Etsy&apos;de sunulmaz. Fiyat bu kipte kombinasyona özel girilmez (küçük yazı kombinasyonun
              etkin fiyatıdır).
            </p>
          )}
          <ComboTable form={form} onForm={onForm} base={base} ship={ship} feeConfig={feeConfig} priceEditable={form.mode === "all"} hideCost={listing} />
        </div>
      )}

      {hidden > 0 && (
        <p className="text-xs text-muted-foreground" role="note" data-testid="hidden-overrides-note">
          Bu kipte kullanılmayan {hidden} fiyat ayarı saklanıyor (kipi değiştirince geri gelir, silinmez).
        </p>
      )}
    </div>
  );
}

// --- Tek varyasyonun değer fiyat tablosu (kip: <varyasyon>'a göre) -------------------------------------------

function VariationValuePriceTable({
  variation,
  base,
  ship,
  feeConfig,
  hideCost = false,
  onVariation,
}: {
  variation: VState;
  base: ReturnType<typeof baseOf>;
  ship: number | null;
  feeConfig: Required<EtsyFeeConfig>;
  hideCost?: boolean;
  onVariation: (fn: (v: VState) => VState) => void;
}) {
  const rows = named(variation);
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Fiyat tablosu için bu varyasyona en az bir değer ekleyin.</p>;
  const groups = groupValues(rows);
  const fieldCell = (value: string, ph: string, field: Field, label: string, onCommit: (v: string) => void) => (
    <PriceField field={field} label={label} value={value} placeholder={ph} onCommit={onCommit} className="w-24" />
  );
  return (
    <div className="max-h-[60vh] max-w-full overflow-auto rounded-xl border">
      <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
        <thead className="sticky top-0 z-10 bg-background">
          <tr>
            <th className="border-b border-r p-1.5 text-left font-medium">{variation.name.trim() || "Değer"}</th>
            <th className="border-b border-r p-1.5 text-right font-medium">Fiyat ($)</th>
            {!hideCost && <th className="border-b border-r p-1.5 text-right font-medium">Maliyet ($)</th>}
            {!hideCost && <th className="border-b p-1.5 text-left font-medium">Net kâr</th>}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g.group ?? "__none__"}>
              {g.group !== null && (
                <tr>
                  <th scope="row" className="border-b border-r bg-muted p-1.5 text-left font-semibold">
                    {g.group}
                  </th>
                  <td className="border-b border-r bg-muted/60 p-0.5">
                    {fieldCell(variation.groups[g.group]?.price ?? "", dollars(base.priceCents), "price", `${g.group} grup fiyat`, (v) =>
                      onVariation((x) => setGroupField(x, g.group as string, "price", v)),
                    )}
                  </td>
                  {!hideCost && (
                    <td className="border-b border-r bg-muted/60 p-0.5">
                      {fieldCell(variation.groups[g.group]?.cost ?? "", dollars(base.costCents), "cost", `${g.group} grup maliyet`, (v) =>
                        onVariation((x) => setGroupField(x, g.group as string, "cost", v)),
                      )}
                    </td>
                  )}
                  {!hideCost && (
                    <td className="border-b bg-muted/60 p-1.5">
                      {(() => {
                        const e = groupEffective(variation, g.group, base);
                        return <ProfitBadge priceCents={e.priceCents} costCents={e.costCents} shippingCents={ship} feeConfig={feeConfig} />;
                      })()}
                    </td>
                  )}
                </tr>
              )}
              {g.rows.map((r) => {
                const e = valueEffective(variation, r, base);
                return (
                  <tr key={r.key}>
                    <th scope="row" className={cn("border-b border-r p-1.5 text-left font-medium", g.group !== null && "pl-4")} title={r.value.trim()}>
                      {g.group !== null ? r.value.trim().slice(g.group.length).replace(/^\s*\/\s*/, "") : r.value.trim()}
                    </th>
                    <td className="border-b border-r p-0.5">
                      {fieldCell(r.price, e.pricePh, "price", `${r.value.trim()} fiyat`, (v) => onVariation((x) => setRowField(x, r.key, "price", v)))}
                    </td>
                    {!hideCost && (
                      <td className="border-b border-r p-0.5">
                        {fieldCell(r.cost, e.costPh, "cost", `${r.value.trim()} maliyet`, (v) => onVariation((x) => setRowField(x, r.key, "cost", v)))}
                      </td>
                    )}
                    {!hideCost && (
                      <td className="border-b p-1.5">
                        <ProfitBadge priceCents={e.priceCents} costCents={e.costCents} shippingCents={ship} feeConfig={feeConfig} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Kombinasyon tablosu -------------------------------------------------------------------------------------

type CellProps = {
  rowKey: string;
  colKey: string;
  r: number;
  c: number;
  field: Field;
  value: string;
  placeholder: string;
  tri: TriState;
  priceEditable: boolean;
  /** Salt okunur özet (etkin fiyat) */
  eff: string;
  title: string;
  label: string;
  onEdit: (rowKey: string, colKey: string, field: Field, value: string) => void;
  onToggle: (target: ToggleTarget, state: TriState) => void;
};

const ComboCell = memo(function ComboCell(p: CellProps) {
  const { rowKey, colKey, field, onEdit, onToggle, tri } = p;
  const commit = useCallback((v: string) => onEdit(rowKey, colKey, field, v), [onEdit, rowKey, colKey, field]);
  const toggleKey = useCallback(() => onToggle({ kind: "cell", a: rowKey, b: colKey }, tri), [onToggle, rowKey, colKey, tri]);
  const off = tri === "off";
  return (
    <td className={cn("border-b border-r p-0.5", off && "bg-muted/60")}>
      <div className={cn("flex w-24 items-center gap-1", off && "opacity-55")} title={p.title || undefined}>
        <ToggleBox kind="cell" a={rowKey} b={colKey} state={tri} label={`${p.label} kombinasyonu`} onToggle={onToggle} />
        {p.priceEditable ? (
          <PriceField
            label={`${p.label} ${field === "price" ? "fiyat" : "maliyet"}`}
            value={p.value}
            placeholder={p.placeholder}
            field={field}
            onCommit={commit}
            nav={{ r: p.r, c: p.c }}
            onToggleKey={toggleKey}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-right text-[11px] tabular-nums text-muted-foreground">{p.eff}</span>
        )}
      </div>
    </td>
  );
});

const HEAD_W = "w-44 min-w-44 sm:w-56 sm:min-w-56";

/** Anahtar hedefini kombinasyon seciciye cevirir (tabSel: 3. varyasyon sekmesi; null = Tumu). */
function selOf(t: ToggleTarget, tabV: string | null): ComboSel {
  const col = (k?: string) => (k === SINGLE ? undefined : k);
  switch (t.kind) {
    case "row":
      return { row: t.a, tab: tabV };
    case "col":
      return { col: col(t.a), tab: tabV };
    case "group":
      return { group: t.a, tab: tabV };
    case "groupCol":
      return { group: t.a, col: col(t.b), tab: tabV };
    case "cell":
      return { row: t.a, col: col(t.b), tab: tabV };
    default:
      return { tab: tabV };
  }
}

function ComboTable({
  form,
  onForm,
  base,
  ship,
  feeConfig,
  priceEditable,
  hideCost = false,
}: {
  form: VarForm;
  onForm: (fn: (f: VarForm) => VarForm) => void;
  base: ReturnType<typeof baseOf>;
  ship: number | null;
  feeConfig: Required<EtsyFeeConfig>;
  priceEditable: boolean;
  hideCost?: boolean;
}) {
  const vars = form.vars;
  const v0 = named(vars[0]);
  const v1 = vars[1] ? named(vars[1]) : null;
  const v2 = vars[2] ? named(vars[2]) : null;
  const [view, setView] = useState<Field>("price");
  const [tabState, setTab] = useState<string>(ALL_TAB);
  const tab = v2 && tabState !== ALL_TAB && v2.some((t) => t.key === tabState) ? tabState : ALL_TAB;
  const tabSel: string | null = v2 && tab !== ALL_TAB ? tab : null;
  const field: Field = priceEditable && !hideCost ? view : "price";

  const columns = v1 ? v1.map((c) => ({ key: c.key, label: c.value.trim() })) : [{ key: SINGLE, label: vars[0].name.trim() || "Değer" }];
  const groups = groupValues(v0);

  // Kararlı geri çağrılar: hücreler memolanır
  const latest = useRef({ form, onForm, tabSel });
  useEffect(() => {
    latest.current = { form, onForm, tabSel };
  });
  const onToggle = useCallback(
    (t: ToggleTarget, state: TriState) => {
      const { form: f, onForm: set } = latest.current;
      const ids = comboIds(f.vars, selOf(t, latest.current.tabSel));
      const off = !nextEnabled(state);
      set((cur) => ({ ...cur, combos: setCombosOff(cur.combos, ids, off) }));
    },
    [],
  );
  const onCellEdit = useCallback(
    (rowKey: string, colKey: string, f: Field, value: string) => {
      const { form: cur, onForm: set } = latest.current;
      const ids = comboIds(cur.vars, selOf({ kind: "cell", a: rowKey, b: colKey }, latest.current.tabSel));
      set((x) => ({ ...x, combos: setCombosField(x.combos, ids, f, value) }));
    },
    [],
  );
  const onHeaderEdit = (t: ToggleTarget, f: Field, value: string) => {
    const ids = comboIds(vars, selOf(t, tabSel));
    onForm((x) => ({ ...x, combos: setCombosField(x.combos, ids, f, value) }));
  };

  const model = useMemo(() => formToModel(form), [form]);
  const eff = useMemo(() => makeResolver(model, base), [model, base]);
  const def = useMemo(() => makeResolver({ ...model, combos: [], priceMode: "all" }, base), [model, base]);

  const allIds = comboIds(vars, { tab: tabSel });
  const enabledInScope = allIds.filter((id) => form.combos[id]?.off !== true).length;
  const noneEnabled = enabledInScope === 0;
  const everyId = comboIds(vars, {});
  const overall = { total: everyId.length, enabled: everyId.filter((id) => form.combos[id]?.off !== true).length };

  if (v0.length === 0 || (v1 && v1.length === 0) || (v2 && v2.length === 0)) {
    return <p className="text-sm text-muted-foreground">Kombinasyon tablosu için her varyasyona en az bir değer ekleyin.</p>;
  }

  const label = field === "price" ? "fiyat" : "maliyet";
  const header = (t: ToggleTarget, tag: string) => {
    if (!priceEditable) return null;
    const cf = commonField(form.combos, comboIds(vars, selOf(t, tabSel)), field);
    return (
      <PriceField
        field={field}
        label={tag}
        className="h-6 w-[4.5rem] shrink-0"
        value={cf.value}
        placeholder={cf.mixed ? "karışık" : ""}
        onCommit={(val) => onHeaderEdit(t, field, val)}
      />
    );
  };
  const triFor = (t: ToggleTarget) => triOf(form.combos, comboIds(vars, selOf(t, tabSel)));
  const allT: ToggleTarget = { kind: "all" };
  const t2 = v2 ? (tabSel ? v2.find((t) => t.key === tabSel) : null) : null;

  // Hücre bilgisi
  const cellView = (r: VRow, c: { key: string; label: string }) => {
    const t: ToggleTarget = { kind: "cell", a: r.key, b: c.key };
    const ids = comboIds(vars, selOf(t, tabSel));
    const cf = commonField(form.combos, ids, field);
    const col = v1 ? v1.find((x) => x.key === c.key) : undefined;
    const keys = [r.value.trim(), ...(col ? [col.value.trim()] : []), ...(v2 ? [(t2 ?? v2[0]).value.trim()] : [])];
    const d = def(keys);
    const e = eff(keys);
    const ph = cf.mixed ? "karışık" : field === "price" ? dollars(d.priceCents) : dollars(d.costCents);
    let title = "";
    if (!hideCost && !(v2 && !tabSel) && e.priceCents > 0 && e.costCents != null) {
      const pr = cellProfit({ priceCents: e.priceCents, costCents: e.costCents }, ship, feeConfig);
      if (pr) title = `Net kâr ${usd(pr.profitCents)} (%${pr.marginPct.toFixed(0)})`;
    }
    return { t, tri: triOf(form.combos, ids), value: cf.value, ph, eff: usd(e.priceCents), title };
  };

  const rowIndexOf = new Map(v0.map((r, i) => [r.key, i]));

  return (
    <div className="min-w-0 space-y-3" data-testid="combo-table">
      {v2 && (
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={`${vars[2].name.trim() || "3. varyasyon"} sekmeleri`}>
          {[{ key: ALL_TAB, label: "Tümü" }, ...v2.map((t) => ({ key: t.key, label: t.value.trim() }))].map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-xs transition-colors",
                tab === t.key ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {v2 && (
        <p className="text-xs text-muted-foreground">
          {tabSel
            ? `Bu sekmede yaptığınız değişiklik yalnızca "${t2?.value.trim()}" içeren kombinasyonları etkiler.`
            : `"Tümü" sekmesi, ${vars[2].name.trim() || "3. varyasyon"} değerlerinin hepsine birden uygulanır (farklıysa "karışık" görünür).`}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <p
          className={cn("rounded-lg border px-3 py-1.5 text-sm tabular-nums", overall.enabled === 0 ? "border-destructive/50 bg-destructive/10 text-destructive" : "bg-muted/40")}
          role={overall.enabled === 0 ? "alert" : undefined}
          data-testid="enabled-counter"
        >
          <strong>{overall.enabled}</strong> etkin / {overall.total} kombinasyon
          {overall.enabled === 0 && " — En az bir kombinasyon etkin olmalı"}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => onToggle(allT, "off")}>
          Tümünü aç{v2 && tabSel ? " (sekme)" : ""}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => onToggle(allT, "on")}>
          Tümünü kapat{v2 && tabSel ? " (sekme)" : ""}
        </Button>
        {priceEditable && !hideCost && (
          <div className="ml-auto inline-flex rounded-lg border p-0.5" role="group" aria-label="Görünüm">
            {(["price", "cost"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={view === f}
                onClick={() => setView(f)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm transition-colors",
                  view === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {f === "price" ? "Fiyat" : "Maliyet"}
              </button>
            ))}
          </div>
        )}
      </div>
      {noneEnabled && !(overall.enabled === 0) && (
        <p className="text-xs text-muted-foreground">Bu kapsamdaki tüm kombinasyonlar kapalı.</p>
      )}

      <div data-ut-scroll className="max-h-[70vh] max-w-full overflow-auto rounded-xl border">
        <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-20 bg-background">
            <tr>
              <th className={cn("sticky left-0 z-30 border-b border-r bg-background p-1.5 text-left align-top font-medium", HEAD_W)}>
                <div className="space-y-1">
                  <div className="truncate text-muted-foreground">
                    {vars[0].name.trim() || "1"}
                    {v1 ? ` \\ ${vars[1].name.trim() || "2"}` : ""}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <ToggleBox kind="all" state={triFor(allT)} label="Tüm kombinasyonlar" onToggle={onToggle} tabbable />
                    <span className="min-w-0 flex-1 font-semibold">Tümü</span>
                    {header(allT, `Tümü ${label}`)}
                  </div>
                </div>
              </th>
              {columns.map((c) => {
                const t: ToggleTarget = { kind: "col", a: c.key };
                return (
                  <th key={c.key} className="min-w-24 border-b border-r bg-background p-1 align-top font-medium">
                    <div className="flex w-24 flex-col items-center gap-1">
                      <div className="flex max-w-full items-center gap-1">
                        {v1 && <ToggleBox kind="col" a={c.key} state={triFor(t)} label={`${c.label} sütunu`} onToggle={onToggle} tabbable />}
                        <span className="truncate" title={c.label}>
                          {v1 ? c.label : ""}
                        </span>
                      </div>
                      {v1 && header(t, `${c.label} sütun ${label}`)}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.group ?? "__none__"}>
                {g.group !== null && (
                  <tr>
                    <th scope="row" className={cn("sticky left-0 z-10 border-b border-r bg-muted p-1.5 text-left font-semibold", HEAD_W)}>
                      <div className="flex items-center gap-1.5">
                        <ToggleBox kind="group" a={g.group} state={triFor({ kind: "group", a: g.group })} label={`${g.group} grubu`} onToggle={onToggle} tabbable />
                        <span className="min-w-0 flex-1 truncate" title={g.group}>
                          {g.group}
                        </span>
                        {header({ kind: "group", a: g.group }, `${g.group} grup ${label}`)}
                      </div>
                    </th>
                    {columns.map((c) => (
                      <td key={c.key} className="border-b border-r bg-muted/60 p-0.5 text-center">
                        {v1 && (
                          <ToggleBox
                            kind="groupCol"
                            a={g.group as string}
                            b={c.key}
                            state={triFor({ kind: "groupCol", a: g.group as string, b: c.key })}
                            label={`${g.group} × ${c.label}`}
                            onToggle={onToggle}
                            className="mx-auto"
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                )}
                {g.rows.map((r) => {
                  const ri = rowIndexOf.get(r.key) ?? 0;
                  const grp = groupOf(r.value.trim());
                  const rt: ToggleTarget = { kind: "row", a: r.key };
                  return (
                    <tr key={r.key}>
                      <th scope="row" className={cn("sticky left-0 z-10 border-b border-r bg-background p-1.5 text-left font-medium", HEAD_W, grp && "pl-4")}>
                        <div className="flex items-center gap-1.5">
                          <ToggleBox kind="row" a={r.key} state={triFor(rt)} label={`${r.value.trim()} satırı`} onToggle={onToggle} tabbable />
                          <span className="min-w-0 flex-1 truncate" title={r.value.trim()}>
                            {grp ? r.value.trim().slice(grp.length).replace(/^\s*\/\s*/, "") : r.value.trim()}
                          </span>
                          {v1 && header(rt, `${r.value.trim()} satır ${label}`)}
                        </div>
                      </th>
                      {columns.map((c, ci) => {
                        const cv = cellView(r, c);
                        return (
                          <ComboCell
                            key={c.key}
                            rowKey={r.key}
                            colKey={c.key}
                            r={ri}
                            c={ci}
                            field={field}
                            value={cv.value}
                            placeholder={cv.ph}
                            tri={cv.tri}
                            priceEditable={priceEditable}
                            eff={cv.eff}
                            title={cv.title}
                            label={v1 ? `${r.value.trim()} / ${c.label}` : r.value.trim()}
                            onEdit={onCellEdit}
                            onToggle={onToggle}
                          />
                        );
                      })}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Dolu kutu = etkin; çizgili kutu = devre dışı (Etsy&apos;de sunulmaz, fiyatı yine de saklanır).
        {priceEditable && " Enter / ↓ / ↑ komşu hücreye geçer, Ctrl+Boşluk hücreyi açıp kapatır; değişiklik kutudan çıkınca işlenir. Gri yazı, boş kutunun kullanacağı değerdir."}
      </p>
    </div>
  );
}

