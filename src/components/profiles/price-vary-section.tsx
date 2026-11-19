"use client";

import { Info } from "lucide-react";
import { Label } from "@/components/ui/label";
import { PRICE_VARY_LABELS, PRICE_VARY_ON, type PriceVaryOn } from "@/lib/listing-types";
import { PRICE_MAX_USD, PRICE_MIN_USD } from "@/lib/etsy/limits";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { FieldError, MoneyInput, SimpleSelect } from "./form-parts";
import { centsOf } from "./money";
import {
  hiddenOverrideCount,
  type CellMap,
  type GroupPriceMap,
  type PricingColorRow,
  type PricingSizeRow,
  type PricingState,
} from "./pricing-state";
import { ProfitBadge } from "./profit-badge";
import { ProfilePriceTable } from "./profile-price-table";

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
  size: "Her beden aynı fiyatı tüm renklerde kullanır. Model grubu (örn. Short Sleeve) veya tek tek beden fiyatı girin.",
  color: "Her renk kendi fiyatını tüm bedenlerde kullanır. Boş bırakılan renk baz fiyatı kullanır.",
  both: "Her beden × renk hücresi kendi fiyatını alır. Grup, satır ve sütun başlıkları altındaki tüm hücrelere toplu fiyat yazar.",
  "variation:2": "Fiyat yalnızca 3. varyasyona göre değişir (yeni varyasyon düzenleyicisinde yönetilir).",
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
 * Profil fiyat bolumunun icerigi: kip secici + baz degerler + birlesik fiyat tablosu (fiyat/maliyet + ac/kapat).
 * Saf sunum: durum yukari tasinir, sunucu cagrisi yoktur. Form bunu <Section> icine yerlestirir.
 */
export function PriceVarySection(props: PriceVarySectionProps) {
  const {
    mode, onMode, sizeName, colorName, sizes, colors, groups, cells,
    basePrice, baseCost, buyerShipping, feeConfig, errors = {},
  } = props;

  const state: PricingState = { mode, basePrice, baseCost, buyerShipping, sizes, colors, groups, cells };
  const hidden = hiddenOverrideCount(state);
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

      <div className="space-y-2">
        <p className="text-sm font-medium">Fiyat tablosu</p>
        <ProfilePriceTable
          mode={mode}
          sizeName={sizeName}
          colorName={colorName}
          sizes={sizes}
          colors={colors}
          groups={groups}
          cells={cells}
          basePrice={basePrice}
          baseCost={baseCost}
          buyerShipping={buyerShipping}
          feeConfig={feeConfig}
          onBasePrice={props.onBasePrice}
          onBaseCost={props.onBaseCost}
          onSizePatch={props.onSizePatch}
          onColorPatch={props.onColorPatch}
          onGroups={props.onGroups}
          onCells={props.onCells}
        />
        <FieldError message={errors.cells} />
      </div>

      {hidden > 0 && (
        <p className="text-xs text-muted-foreground" role="note" data-testid="hidden-overrides-note">
          Bu kipte kullanılmayan {hidden} fiyat ayarı saklanıyor (kipi değiştirince geri gelir, silinmez).
        </p>
      )}
    </div>
  );
}
