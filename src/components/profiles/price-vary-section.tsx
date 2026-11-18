"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Info } from "lucide-react";
import { Label } from "@/components/ui/label";
import { PRICE_VARY_LABELS, PRICE_VARY_ON, type PriceVaryOn } from "@/lib/listing-types";
import { PRICE_MAX_USD, PRICE_MIN_USD } from "@/lib/etsy/limits";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { ColorPricesTable } from "./color-prices-table";
import { ComboToggleGrid } from "./combo-toggle-grid";
import { FieldError, MoneyInput, SimpleSelect } from "./form-parts";
import { centsOf } from "./money";
import { MatrixEditor } from "./matrix-editor";
import {
  hiddenOverrideCount,
  namedSizesOf,
  type CellMap,
  type GroupPriceMap,
  type PricingColorRow,
  type PricingSizeRow,
  type PricingState,
} from "./pricing-state";
import { ProfitBadge } from "./profit-badge";
import { SizeGroupsTable } from "./size-groups-table";

export type PriceVarySectionProps = {
  mode: PriceVaryOn;
  onMode: (mode: PriceVaryOn) => void;
  sizeName: string;
  colorName: string;
  sizes: PricingSizeRow[];
  colors: PricingColorRow[];
  groups: GroupPriceMap;
  cells: CellMap;
  /** Dolar metinleri (form girdisi) */
  basePrice: string;
  baseCost: string;
  buyerShipping: string;
  onBasePrice: (v: string) => void;
  onBaseCost: (v: string) => void;
  onBuyerShipping: (v: string) => void;
  feeConfig: Required<EtsyFeeConfig>;
  /** Alan hatalari (zod): price, baseCost, buyerShipping, cells */
  errors?: Partial<Record<"price" | "baseCost" | "buyerShipping" | "cells", string>>;
  onSizePatch: (key: string, patch: Partial<Pick<PricingSizeRow, "price" | "cost">>) => void;
  onColorPatch: (key: string, patch: Partial<Pick<PricingColorRow, "price" | "cost">>) => void;
  onGroups: (updater: (prev: GroupPriceMap) => GroupPriceMap) => void;
  onCells: (updater: (prev: CellMap) => CellMap) => void;
};

const MODE_HELP: Record<PriceVaryOn, string> = {
  none: "Tüm bedenler ve renkler aynı fiyat ve maliyeti kullanır.",
  size: "Her beden aynı fiyatı tüm renklerde kullanır. Model grubu (örn. Short Sleeve) fiyatı girin; gerekirse tek tek bedenleri ayrıca değiştirin.",
  color: "Her renk kendi fiyatını tüm bedenlerde kullanır. Boş bırakılan renk baz fiyatı kullanır.",
  both: "Her beden × renk hücresi kendi fiyatını alabilir. Sıra: hücre → beden → model grubu → renk → baz.",
};

function etsyNote(mode: PriceVaryOn, sizeName: string, colorName: string): string {
  const s = sizeName.trim() || "Size";
  const c = colorName.trim() || "Color";
  switch (mode) {
    case "none":
      return "Etsy'de: fiyat varyasyona göre değişmez (tek fiyat).";
    case "size":
      return `Etsy'de: "Prices vary for each ${s}" seçilir.`;
    case "color":
      return `Etsy'de: "Prices vary for each ${c}" seçilir.`;
    default:
      return `Etsy'de: "Prices vary for each ${s}" ve "${c}" seçilir (her kombinasyon ayrı fiyat).`;
  }
}

/**
 * Profil fiyat bolumunun icerigi: kip secici + kipe gore girdiler + kombinasyon ac/kapat izgarasi.
 * Saf sunum: durum yukari tasinir, sunucu cagrisi yoktur. Form bunu <Section> icine yerlestirir.
 */
export function PriceVarySection(props: PriceVarySectionProps) {
  const {
    mode, onMode, sizeName, colorName, sizes, colors, groups, cells,
    basePrice, baseCost, buyerShipping, feeConfig, errors = {},
  } = props;
  const [groupsOpen, setGroupsOpen] = useState(false);

  const state: PricingState = { mode, basePrice, baseCost, buyerShipping, sizes, colors, groups, cells };
  const hidden = hiddenOverrideCount(state);
  const hasSizes = namedSizesOf(sizes).length > 0;
  const hasColors = namedSizesOf(colors).length > 0;
  const ship = centsOf(buyerShipping);
  const baseValues = { priceCents: centsOf(basePrice), costCents: centsOf(baseCost) };
  const modeItems = PRICE_VARY_ON.map((m) => ({ value: m, label: PRICE_VARY_LABELS[m] }));
  const none = mode === "none";

  return (
    <div className="space-y-5">
      <div className="space-y-1.5 md:max-w-sm">
        <Label htmlFor="priceVaryOn">Fiyat neye göre değişsin</Label>
        <SimpleSelect id="priceVaryOn" value={mode} onChange={(v) => onMode(v as PriceVaryOn)} items={modeItems} />
        <p className="text-xs text-muted-foreground">{MODE_HELP[mode]}</p>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>{etsyNote(mode, sizeName, colorName)} Maliyet de aynı kipi izler.</span>
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="pvPrice">
            {none ? "Fiyat" : "Baz fiyat"} (USD, {PRICE_MIN_USD.toFixed(2)} – {PRICE_MAX_USD.toLocaleString("en-US")})
          </Label>
          <MoneyInput id="pvPrice" value={basePrice} onChange={props.onBasePrice} invalid={Boolean(errors.price)} />
          {!none && <p className="text-xs text-muted-foreground">Fiyatı boş olan beden/grup/renk için.</p>}
          <FieldError message={errors.price} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="baseCost">{none ? "Maliyet" : "Baz üretim maliyeti"} ($)</Label>
          <MoneyInput id="baseCost" value={baseCost} onChange={props.onBaseCost} invalid={Boolean(errors.baseCost)} />
          {!none && <p className="text-xs text-muted-foreground">Kendi maliyeti olmayanlar için.</p>}
          <FieldError message={errors.baseCost} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="buyerShipping">Alıcının ödediği kargo ($)</Label>
          <MoneyInput
            id="buyerShipping"
            value={buyerShipping}
            onChange={props.onBuyerShipping}
            invalid={Boolean(errors.buyerShipping)}
          />
          <p className="text-xs text-muted-foreground">Yalnızca ücret/kâr hesabında kullanılır.</p>
          <FieldError message={errors.buyerShipping} />
        </div>
      </div>

      {none && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Net kâr (Etsy ücretleri düşülmüş):</span>
          <ProfitBadge
            priceCents={baseValues.priceCents}
            costCents={baseValues.costCents}
            shippingCents={ship}
            feeConfig={feeConfig}
          />
        </div>
      )}

      {mode === "size" && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Model grupları ve bedenler</p>
          <p className="text-xs text-muted-foreground">
            Grup fiyatı boşsa baz fiyat kullanılır. Bir grubu açıp tek tek bedenlere özel fiyat verebilirsiniz; boş
            bırakılan beden grup fiyatını alır.
          </p>
          <SizeGroupsTable
            state={state}
            feeConfig={feeConfig}
            sizeName={sizeName}
            onGroups={props.onGroups}
            onSizePatch={props.onSizePatch}
          />
        </div>
      )}

      {mode === "color" && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Renk fiyatları</p>
          <ColorPricesTable state={state} feeConfig={feeConfig} colorName={colorName} onColorPatch={props.onColorPatch} />
        </div>
      )}

      {mode === "both" && (
        <div className="space-y-4">
          <div className="space-y-2 rounded-xl border p-3">
            <button
              type="button"
              className="flex w-full items-center gap-1 text-left text-sm font-medium"
              aria-expanded={groupsOpen}
              onClick={() => setGroupsOpen((o) => !o)}
            >
              {groupsOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              Model grubu ve beden fiyatları (isteğe bağlı)
            </button>
            {groupsOpen && (
              <>
                <p className="text-xs text-muted-foreground">
                  Hücresi boş olan kombinasyonlar önce bedenin, sonra grubun, sonra rengin fiyatını kullanır.
                </p>
                <SizeGroupsTable
                  state={state}
                  feeConfig={feeConfig}
                  sizeName={sizeName}
                  onGroups={props.onGroups}
                  onSizePatch={props.onSizePatch}
                />
              </>
            )}
          </div>
          <div className="space-y-2 rounded-xl border p-3">
            <p className="text-sm font-medium">Renk fiyatları (isteğe bağlı)</p>
            <ColorPricesTable state={state} feeConfig={feeConfig} colorName={colorName} onColorPatch={props.onColorPatch} />
          </div>
          <MatrixEditor
            sizes={sizes}
            colors={colors}
            groups={groups}
            cells={cells}
            onCells={props.onCells}
            basePrice={basePrice}
            baseCost={baseCost}
            buyerShipping={buyerShipping}
            feeConfig={feeConfig}
            sizeName={sizeName}
            colorName={colorName}
          />
        </div>
      )}

      {hidden > 0 && (
        <p className="text-xs text-muted-foreground" role="note" data-testid="hidden-overrides-note">
          Bu kipte kullanılmayan {hidden} fiyat ayarı saklanıyor (kipi değiştirince geri gelir, silinmez).
        </p>
      )}

      <div className="space-y-2 border-t pt-4">
        <p className="text-sm font-medium">Kombinasyonlar (aç / kapat)</p>
        {hasSizes && hasColors ? (
          <ComboToggleGrid
            sizes={sizes}
            colors={colors}
            cells={cells}
            onCells={props.onCells}
            sizeName={sizeName}
            colorName={colorName}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Kombinasyonları açıp kapatmak için en az bir beden ve bir renk ekleyin.
          </p>
        )}
        <FieldError message={errors.cells} />
      </div>
    </div>
  );
}
