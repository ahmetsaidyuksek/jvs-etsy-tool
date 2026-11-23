"use client";

// Genel varyasyon fiyat/maliyet/kombinasyon paneli: kip seçici + baz değerler + (kipe göre) değer tablosu + kombinasyon tablosu.
// Kombinasyon tablosu: satırlar = 1. varyasyon, sütunlar = 2. varyasyon, 3. varyasyon varsa sekmeler (+ "Tümü").
// Saf sunum: durum yukarıda (VarForm), sunucu çağrısı yok.
import { useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { Label } from "@/components/ui/label";
import type { TFunction } from "@/lib/i18n/translate";
import { PRICE_MAX_USD, PRICE_MIN_USD } from "@/lib/etsy/limits";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { cellProfit } from "@/lib/profiles/matrix";
import { makeResolver } from "@/lib/variations/combos";
import { priceModeIndex } from "@/lib/variations/model";
import { cn } from "@/lib/utils";
import { nextEnabled, type ToggleTarget, type TriState } from "@/components/pricing/unified-price-model";
import { PriceField, ToggleBox } from "@/components/pricing/unified-price-parts";
import { FieldError, MoneyInput, SimpleSelect } from "./form-parts";
import { centsOf, dollars, usd } from "./money";
import { ProfitBadge } from "./profit-badge";
import {
  baseOf,
  comboIds,
  commonField,
  formToModel,
  hiddenOverrideCount,
  modeItems,
  setCombosField,
  setCombosOff,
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

function modeHelp(form: VarForm, t: TFunction): string {
  const k = priceModeIndex(form.mode);
  switch (form.mode) {
    case "none":
      return t("ppr.modeNone");
    case "all":
      return t("ppr.modeAll");
    default:
      return t("ppr.modeOne", { name: form.vars[k ?? 0]?.name.trim() || t("ppr.selectedFallback") });
  }
}

function etsyNote(form: VarForm, t: TFunction): string {
  const names = form.vars.map((v, i) => v.name.trim() || t("ppr.variationN", { n: i + 1 }));
  const k = priceModeIndex(form.mode);
  switch (form.mode) {
    case "none":
      return t("ppr.etsyNone");
    case "all":
      return `${t("ppr.etsyAll", { list: names.map((n) => `"Prices vary for each ${n}"`).join(t("ppr.joinAnd")) })}${form.vars.length >= 3 ? t("ppr.cap400") : ""}`;
    default:
      return `${t("ppr.etsyOne", { name: names[k ?? 0] })}${form.vars.length >= 3 ? t("ppr.cap2500") : ""}`;
  }
}

export function VariationPricing(props: VariationPricingProps) {
  const t = useT();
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
        <Label htmlFor="priceVaryOn">{t("ppr.varyOn")}</Label>
        <SimpleSelect
          id="priceVaryOn"
          value={form.mode}
          onChange={(m) => onForm((f) => ({ ...f, mode: m as VarForm["mode"] }))}
          items={modeItems(form.vars, t)}
        />
        <p className="text-xs text-muted-foreground">{modeHelp(form, t)}</p>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>{etsyNote(form, t)}{listing ? "" : t("ppr.costFollows")}</span>
        </p>
      </div>

      <div className={cn("grid gap-4", !listing && "md:grid-cols-3")}>
        <div className="space-y-1.5">
          <Label htmlFor="pvPrice">
            {t("ppr.priceRange", {
              label: listing ? t("ppr.listingPrice") : none ? t("ppr.price") : t("ppr.basePrice"),
              min: PRICE_MIN_USD.toFixed(2),
              max: PRICE_MAX_USD.toLocaleString("en-US"),
            })}
          </Label>
          <MoneyInput id="pvPrice" value={basePrice} onChange={props.onBasePrice} invalid={Boolean(errors.price)} />
          {!none && <p className="text-xs text-muted-foreground">{t("ppr.emptyPriceHint")}</p>}
          <FieldError message={errors.price} />
        </div>
        {!listing && (
        <div className="space-y-1.5">
          <Label htmlFor="baseCost">{t("ppr.costUsd", { label: none ? t("ppr.cost") : t("ppr.baseCost") })}</Label>
          <MoneyInput id="baseCost" value={baseCost} onChange={props.onBaseCost} invalid={Boolean(errors.baseCost)} />
          {!none && <p className="text-xs text-muted-foreground">{t("ppr.emptyCostHint")}</p>}
          <FieldError message={errors.baseCost} />
        </div>
        )}
        {!listing && (
        <div className="space-y-1.5">
          <Label htmlFor="buyerShipping">{t("ppr.shipping")}</Label>
          <MoneyInput id="buyerShipping" value={buyerShipping} onChange={props.onBuyerShipping} invalid={Boolean(errors.buyerShipping)} />
          <p className="text-xs text-muted-foreground">{t("ppr.shippingHint")}</p>
          <FieldError message={errors.buyerShipping} />
        </div>
        )}
      </div>

      {!listing && (none || !hasVars) && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("ppr.netProfit")}</span>
          <ProfitBadge priceCents={base.priceCents} costCents={base.costCents} shippingCents={ship} feeConfig={feeConfig} />
        </div>
      )}

      {k !== null && form.vars[k] && (
        <div className="space-y-2" data-testid="variation-price-table">
          <p className="text-sm font-medium">{t("ppr.valueTable", { name: form.vars[k].name.trim() || t("ppr.variationFallback") })}</p>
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
          <p className="text-sm font-medium">{form.mode === "all" ? t("ppr.comboTableAll") : t("ppr.comboToggle")}</p>
          {form.mode !== "all" && (
            <p className="text-xs text-muted-foreground">
              {t("ppr.comboOffHint")}
            </p>
          )}
          <ComboTable form={form} onForm={onForm} base={base} ship={ship} feeConfig={feeConfig} priceEditable={form.mode === "all"} hideCost={listing} />
        </div>
      )}

      {hidden > 0 && (
        <p className="text-xs text-muted-foreground" role="note" data-testid="hidden-overrides-note">
          {t("ppr.hidden", { count: hidden })}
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
  const t = useT();
  const rows = named(variation);
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t("ppr.valueTableEmpty")}</p>;
  const fieldCell = (value: string, ph: string, field: Field, label: string, onCommit: (v: string) => void) => (
    <PriceField field={field} label={label} value={value} placeholder={ph} onCommit={onCommit} className="w-24" />
  );
  return (
    <div className="max-h-[60vh] max-w-full overflow-auto rounded-xl border">
      <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
        <thead className="sticky top-0 z-10 bg-background">
          <tr>
            <th className="border-b border-r p-1.5 text-left font-medium">{variation.name.trim() || t("ppr.valueFallback")}</th>
            <th className="border-b border-r p-1.5 text-right font-medium">{t("ppr.colPrice")}</th>
            {!hideCost && <th className="border-b border-r p-1.5 text-right font-medium">{t("ppr.colCost")}</th>}
            {!hideCost && <th className="border-b p-1.5 text-left font-medium">{t("ppr.colProfit")}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const e = valueEffective(r, base);
            return (
              <tr key={r.key}>
                <th scope="row" className="border-b border-r p-1.5 text-left font-medium" title={r.value.trim()}>
                  {r.value.trim()}
                </th>
                <td className="border-b border-r p-0.5">
                  {fieldCell(r.price, e.pricePh, "price", t("ppr.priceAria", { value: r.value.trim() }), (v) => onVariation((x) => setRowField(x, r.key, "price", v)))}
                </td>
                {!hideCost && (
                  <td className="border-b border-r p-0.5">
                    {fieldCell(r.cost, e.costPh, "cost", t("ppr.costAria", { value: r.value.trim() }), (v) => onVariation((x) => setRowField(x, r.key, "cost", v)))}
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
  const t = useT();
  const { rowKey, colKey, field, onEdit, onToggle, tri } = p;
  const commit = useCallback((v: string) => onEdit(rowKey, colKey, field, v), [onEdit, rowKey, colKey, field]);
  const toggleKey = useCallback(() => onToggle({ kind: "cell", a: rowKey, b: colKey }, tri), [onToggle, rowKey, colKey, tri]);
  const off = tri === "off";
  return (
    <td className={cn("border-b border-r p-0.5", off && "bg-muted/60")}>
      <div className={cn("flex w-24 items-center gap-1", off && "opacity-55")} title={p.title || undefined}>
        <ToggleBox kind="cell" a={rowKey} b={colKey} state={tri} label={t("ppr.comboAria", { label: p.label })} onToggle={onToggle} />
        {p.priceEditable ? (
          <PriceField
            label={`${p.label} ${field === "price" ? t("ppr.fieldPrice") : t("ppr.fieldCost")}`}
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
  const tx = useT();
  const vars = form.vars;
  const v0 = named(vars[0]);
  const v1 = vars[1] ? named(vars[1]) : null;
  const v2 = vars[2] ? named(vars[2]) : null;
  const [view, setView] = useState<Field>("price");
  const [tabState, setTab] = useState<string>(ALL_TAB);
  const tab = v2 && tabState !== ALL_TAB && v2.some((t) => t.key === tabState) ? tabState : ALL_TAB;
  const tabSel: string | null = v2 && tab !== ALL_TAB ? tab : null;
  const field: Field = priceEditable && !hideCost ? view : "price";

  const columns = v1 ? v1.map((c) => ({ key: c.key, label: c.value.trim() })) : [{ key: SINGLE, label: vars[0].name.trim() || tx("ppr.valueFallback") }];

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
    return <p className="text-sm text-muted-foreground">{tx("ppr.comboTableEmpty")}</p>;
  }

  const label = field === "price" ? tx("ppr.fieldPrice") : tx("ppr.fieldCost");
  const header = (t: ToggleTarget, tag: string) => {
    if (!priceEditable) return null;
    const cf = commonField(form.combos, comboIds(vars, selOf(t, tabSel)), field);
    return (
      <PriceField
        field={field}
        label={tag}
        className="h-6 w-[4.5rem] shrink-0"
        value={cf.value}
        placeholder={cf.mixed ? tx("ppr.mixed") : ""}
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
    const ph = cf.mixed ? tx("ppr.mixed") : field === "price" ? dollars(d.priceCents) : dollars(d.costCents);
    let title = "";
    if (!hideCost && !(v2 && !tabSel) && e.priceCents > 0 && e.costCents != null) {
      const pr = cellProfit({ priceCents: e.priceCents, costCents: e.costCents }, ship, feeConfig);
      if (pr) title = tx("ppr.profitTitle", { profit: usd(pr.profitCents), margin: pr.marginPct.toFixed(0) });
    }
    return { t, tri: triOf(form.combos, ids), value: cf.value, ph, eff: usd(e.priceCents), title };
  };

  return (
    <div className="min-w-0 space-y-3" data-testid="combo-table">
      {v2 && (
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={tx("ppr.tabsAria", { name: vars[2].name.trim() || tx("ppr.thirdFallback") })}>
          {[{ key: ALL_TAB, label: tx("ppr.all") }, ...v2.map((t) => ({ key: t.key, label: t.value.trim() }))].map((t) => (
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
            ? tx("ppr.tabNote", { value: t2?.value.trim() ?? "" })
            : tx("ppr.allTabNote", { name: vars[2].name.trim() || tx("ppr.thirdFallback") })}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <p
          className={cn("rounded-lg border px-3 py-1.5 text-sm tabular-nums", overall.enabled === 0 ? "border-destructive/50 bg-destructive/10 text-destructive" : "bg-muted/40")}
          role={overall.enabled === 0 ? "alert" : undefined}
          data-testid="enabled-counter"
        >
          <strong>{overall.enabled}</strong> {tx("ppr.enabledOf", { total: overall.total })}
          {overall.enabled === 0 && ` — ${tx("ppr.atLeastOne")}`}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => onToggle(allT, "off")}>
          {tx("ppr.enableAll")}{v2 && tabSel ? tx("ppr.tabSuffix") : ""}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => onToggle(allT, "on")}>
          {tx("ppr.disableAll")}{v2 && tabSel ? tx("ppr.tabSuffix") : ""}
        </Button>
        {priceEditable && !hideCost && (
          <div className="ml-auto inline-flex rounded-lg border p-0.5" role="group" aria-label={tx("ppr.viewAria")}>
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
                {f === "price" ? tx("ppr.price") : tx("ppr.cost")}
              </button>
            ))}
          </div>
        )}
      </div>
      {noneEnabled && !(overall.enabled === 0) && (
        <p className="text-xs text-muted-foreground">{tx("ppr.scopeAllOff")}</p>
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
                    <ToggleBox kind="all" state={triFor(allT)} label={tx("ppr.allCombosAria")} onToggle={onToggle} tabbable />
                    <span className="min-w-0 flex-1 font-semibold">{tx("ppr.all")}</span>
                    {header(allT, tx("ppr.allField", { field: label }))}
                  </div>
                </div>
              </th>
              {columns.map((c) => {
                const t: ToggleTarget = { kind: "col", a: c.key };
                return (
                  <th key={c.key} className="min-w-24 border-b border-r bg-background p-1 align-top font-medium">
                    <div className="flex w-24 flex-col items-center gap-1">
                      <div className="flex max-w-full items-center gap-1">
                        {v1 && <ToggleBox kind="col" a={c.key} state={triFor(t)} label={tx("ppr.colAria", { name: c.label })} onToggle={onToggle} tabbable />}
                        <span className="truncate" title={c.label}>
                          {v1 ? c.label : ""}
                        </span>
                      </div>
                      {v1 && header(t, tx("ppr.colField", { name: c.label, field: label }))}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {v0.map((r, ri) => {
              const rt: ToggleTarget = { kind: "row", a: r.key };
              return (
                <tr key={r.key}>
                  <th scope="row" className={cn("sticky left-0 z-10 border-b border-r bg-background p-1.5 text-left font-medium", HEAD_W)}>
                    <div className="flex items-center gap-1.5">
                      <ToggleBox kind="row" a={r.key} state={triFor(rt)} label={tx("ppr.rowAria", { name: r.value.trim() })} onToggle={onToggle} tabbable />
                      <span className="min-w-0 flex-1 truncate" title={r.value.trim()}>
                        {r.value.trim()}
                      </span>
                      {v1 && header(rt, tx("ppr.rowField", { name: r.value.trim(), field: label }))}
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
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        {tx("ppr.legend")}
        {priceEditable && tx("ppr.legendNav")}
      </p>
    </div>
  );
}

