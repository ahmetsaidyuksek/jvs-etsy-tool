"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { validatePriceCents } from "@/lib/etsy/limits";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { sizeGroupOf } from "@/lib/profiles/types";
import { cn } from "@/lib/utils";
import { MoneyInput } from "./form-parts";
import { centsOf, dollars } from "./money";
import {
  groupValues,
  sizeValues,
  type GroupPriceMap,
  type GroupPriceState,
  type PricingSizeRow,
  type PricingState,
} from "./pricing-state";
import { ProfitBadge } from "./profit-badge";

const priceInvalid = (s: string) => s.trim() !== "" && validatePriceCents(centsOf(s), "Fiyat") != null;
const costInvalid = (s: string) => s.trim() !== "" && centsOf(s) == null;

type Unit = { kind: "group"; group: string; sizes: PricingSizeRow[] } | { kind: "single"; size: PricingSizeRow };

/** Beden listesini gruplara (ilk gorunme sirasiyla) ve grupsuz tek satirlara boler. */
function unitsOf(sizes: readonly PricingSizeRow[]): Unit[] {
  const out: Unit[] = [];
  for (const s of sizes) {
    const g = sizeGroupOf(s.value.trim());
    if (!g) {
      out.push({ kind: "single", size: s });
      continue;
    }
    const existing = out.find((u): u is Extract<Unit, { kind: "group" }> => u.kind === "group" && u.group === g);
    if (existing) existing.sizes.push(s);
    else out.push({ kind: "group", group: g, sizes: [s] });
  }
  return out;
}

/**
 * Model gruplari tablosu: "Short Sleeve / S" gibi bedenlerin " / " oncesi grup. Grup fiyati/maliyeti ve
 * (acilinca) bedene ozel fiyat/maliyet. Bos = ust degeri (beden > grup > baz) kullan. Bedensiz-grup bedenler tek satirdir.
 * Veri sunucuya gitmez; degisiklikler `onGroups` / `onSizePatch` ile bildirilir.
 */
export function SizeGroupsTable({
  state,
  feeConfig,
  sizeName,
  onGroups,
  onSizePatch,
}: {
  /** Yalnizca sizes/groups/basePrice/baseCost/buyerShipping okunur */
  state: PricingState;
  feeConfig: Required<EtsyFeeConfig>;
  sizeName: string;
  onGroups: (updater: (prev: GroupPriceMap) => GroupPriceMap) => void;
  onSizePatch: (key: string, patch: Partial<Pick<PricingSizeRow, "price" | "cost">>) => void;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const named = state.sizes.filter((s) => s.value.trim());
  const units = unitsOf(named);
  const ship = centsOf(state.buyerShipping ?? "");
  const baseP = centsOf(state.basePrice);
  const baseC = centsOf(state.baseCost);
  const noCells = { ...state, cells: {} };

  if (named.length === 0) {
    return <p className="text-sm text-muted-foreground">Önce Bedenler bölümünden beden ekleyin.</p>;
  }

  function patchGroup(group: string, patch: Partial<GroupPriceState>) {
    onGroups((prev) => {
      const merged = { ...(prev[group] ?? { price: "", cost: "" }), ...patch };
      const next = { ...prev };
      if (!merged.price.trim() && !merged.cost.trim()) delete next[group];
      else next[group] = merged;
      return next;
    });
  }

  const basePh = (c: number | null, fallback: string) => (c == null ? fallback : dollars(c));

  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[minmax(8rem,1fr)_7.5rem_7.5rem_7rem] gap-2 px-1 text-xs text-muted-foreground sm:grid">
        <span>{sizeName.trim() || "Model / beden"}</span>
        <span>Fiyat $</span>
        <span>Maliyet $</span>
        <span>Net kâr</span>
      </div>
      {units.map((u) => {
        if (u.kind === "single") {
          const s = u.size;
          const v = sizeValues(noCells, s);
          return (
            <div key={s.key} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[minmax(8rem,1fr)_7.5rem_7.5rem_7rem]">
              <span className="col-span-2 truncate pl-6 text-sm font-medium sm:col-span-1">{s.value}</span>
              <MoneyInput
                label={`${s.value} fiyat`}
                value={s.price}
                placeholder={basePh(baseP, "baz")}
                invalid={priceInvalid(s.price)}
                onChange={(val) => onSizePatch(s.key, { price: val })}
              />
              <MoneyInput
                label={`${s.value} maliyet`}
                value={s.cost}
                placeholder={basePh(baseC, "baz")}
                invalid={costInvalid(s.cost)}
                onChange={(val) => onSizePatch(s.key, { cost: val })}
              />
              <ProfitBadge priceCents={v.priceCents} costCents={v.costCents} shippingCents={ship} feeConfig={feeConfig} />
            </div>
          );
        }
        const g = state.groups[u.group] ?? { price: "", cost: "" };
        const gv = groupValues(noCells, u.group);
        const expanded = open[u.group] === true;
        const overrides = u.sizes.filter((s) => s.price.trim() || s.cost.trim()).length;
        return (
          <Fragment key={u.group}>
            <div className="grid grid-cols-2 items-center gap-2 rounded-lg bg-muted/40 py-1 sm:grid-cols-[minmax(8rem,1fr)_7.5rem_7.5rem_7rem]">
              <button
                type="button"
                className="col-span-2 flex min-w-0 items-center gap-1 text-left text-sm font-medium sm:col-span-1"
                aria-expanded={expanded}
                onClick={() => setOpen((o) => ({ ...o, [u.group]: !expanded }))}
              >
                {expanded ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                <span className="truncate">{u.group}</span>
                <span className="shrink-0 text-xs font-normal text-muted-foreground">
                  ({u.sizes.length} beden{overrides > 0 ? `, ${overrides} özel` : ""})
                </span>
              </button>
              <MoneyInput
                label={`${u.group} grup fiyatı`}
                value={g.price}
                placeholder={basePh(baseP, "baz")}
                invalid={priceInvalid(g.price)}
                onChange={(val) => patchGroup(u.group, { price: val })}
              />
              <MoneyInput
                label={`${u.group} grup maliyeti`}
                value={g.cost}
                placeholder={basePh(baseC, "baz")}
                invalid={costInvalid(g.cost)}
                onChange={(val) => patchGroup(u.group, { cost: val })}
              />
              <ProfitBadge priceCents={gv.priceCents} costCents={gv.costCents} shippingCents={ship} feeConfig={feeConfig} />
            </div>
            {expanded &&
              u.sizes.map((s) => {
                const v = sizeValues(noCells, s);
                const gp = groupValues(noCells, u.group);
                const label = s.value.slice(u.group.length).replace(/^\s*\/\s*/, "") || s.value;
                const hasOverride = s.price.trim() !== "" || s.cost.trim() !== "";
                return (
                  <div
                    key={s.key}
                    className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[minmax(8rem,1fr)_7.5rem_7.5rem_7rem]"
                  >
                    <span className="col-span-2 flex items-center gap-1 pl-7 text-sm sm:col-span-1">
                      <span className="truncate">{label}</span>
                      {hasOverride && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`${s.value} özel fiyatını temizle`}
                          onClick={() => onSizePatch(s.key, { price: "", cost: "" })}
                        >
                          <X />
                        </Button>
                      )}
                    </span>
                    <MoneyInput
                      className="h-8"
                      label={`${s.value} fiyat`}
                      value={s.price}
                      placeholder={dollars(gp.priceCents)}
                      invalid={priceInvalid(s.price)}
                      onChange={(val) => onSizePatch(s.key, { price: val })}
                    />
                    <MoneyInput
                      className="h-8"
                      label={`${s.value} maliyet`}
                      value={s.cost}
                      placeholder={gp.costCents == null ? "baz" : dollars(gp.costCents)}
                      invalid={costInvalid(s.cost)}
                      onChange={(val) => onSizePatch(s.key, { cost: val })}
                    />
                    <ProfitBadge
                      className={cn(!hasOverride && "text-muted-foreground")}
                      priceCents={v.priceCents}
                      costCents={v.costCents}
                      shippingCents={ship}
                      feeConfig={feeConfig}
                    />
                  </div>
                );
              })}
          </Fragment>
        );
      })}
    </div>
  );
}
