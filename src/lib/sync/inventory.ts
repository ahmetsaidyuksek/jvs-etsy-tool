// Etsy envanter govdesi (updateListingInventory). Saf; "server-only" yok.
// Fiyat, adet ve SKU HER ZAMAN envanterle gider (varyasyonsuz ilanda da: tek urun, property_values bos).
// Kaynak: OpenAPI updateListingInventory + "Listings Tutorial" (ozel varyasyon: property_id 513/514, value_ids [],
// property_name, scale_id null; *_on_property kurali: bir liste TUM ozellikleri iceriyorsa digerleri bos ya da
// tum ozellikleri icermeli; readiness_state_id her teklifte zorunlu anahtar, listing duzeyinde ise hepsinde ayni).
import type { UpdateInventoryInput } from "@/lib/etsy/types";
import {
  PRICE_VARY_LABELS,
  fromCents,
  priceMatrixKey,
  type ListingDTO,
  type ListingVariationDTO,
  type PriceVaryOn,
} from "@/lib/listing-types";
import { SyncError } from "./errors";

/** Etsy'de ozel (custom) varyasyon ozellikleri icin sabit ozellik kimlikleri (3. = 516, kullanilmiyor). */
export const CUSTOM_PROPERTY_IDS = [513, 514] as const;

/** *_on_property kuralini saglar: biri tum ozellikleri iceriyorsa bos olmayan digerleri de tumunu icerir. */
export function normalizeOnProperty(lists: number[][], allIds: number[]): number[][] {
  const anyFull = allIds.length > 0 && lists.some((l) => l.length === allIds.length);
  return lists.map((l) => (l.length === 0 ? [] : anyFull ? [...allIds] : l));
}

/** Ozellik adlari (profilin sizeName/colorName). Verilmezse konuma/ada gore tahmin edilir. */
export type InventoryOpts = { sizePropertyName?: string; colorPropertyName?: string };

type AxisProp = { name: string };

/**
 * Hangi varyasyon ozelligi "beden", hangisi "renk": ilanda bu bilgi saklanmaz; varyasyon gruplari profildeki
 * sirayla (1. beden, 2. renk) yazilir. Sira: (1) opts adlari verildiyse ada gore (buyuk/kucuk harf duyarsiz),
 * (2) iki ozellik varsa 1. = beden, 2. = renk, (3) tek ozellik varsa adi renk/color/colour icerirse renk, aksi halde beden.
 * Dondurur: ozellik dizini (props sirasi); bulunamayan eksen undefined.
 */
export function identifyAxes(props: readonly AxisProp[], opts: InventoryOpts = {}): { size?: number; color?: number } {
  const norm = (v: string) => v.trim().toLowerCase();
  if (opts.sizePropertyName && opts.colorPropertyName) {
    const size = props.findIndex((p) => norm(p.name) === norm(opts.sizePropertyName!));
    const color = props.findIndex((p) => norm(p.name) === norm(opts.colorPropertyName!));
    if (size >= 0 || color >= 0) return { size: size >= 0 ? size : undefined, color: color >= 0 ? color : undefined };
  }
  if (props.length >= 2) return { size: 0, color: 1 };
  if (props.length === 1) return /colou?r|renk/i.test(props[0].name) ? { color: 0 } : { size: 0 };
  return {};
}

/** Kipin fiyat degistirdigi ozellik dizinleri. Tek ozellikte (eksen eslesmese de) her degisken kip o ozelligi secer. */
function modePropIndices(mode: PriceVaryOn, props: readonly AxisProp[], opts: InventoryOpts): number[] {
  if (mode === "none") return [];
  const axes = identifyAxes(props, opts);
  const out = new Set<number>();
  const single = props.length === 1 ? 0 : undefined;
  if (mode === "size" || mode === "both") {
    const i = axes.size ?? single;
    if (i !== undefined) out.add(i);
  }
  if (mode === "color" || mode === "both") {
    const i = axes.color ?? single;
    if (i !== undefined) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function buildInventory(l: ListingDTO, readinessStateId: number | null, opts: InventoryOpts = {}): UpdateInventoryInput {
  const groups = new Map<string, ListingVariationDTO[]>();
  for (const v of l.variations) {
    const arr = groups.get(v.propertyName) ?? [];
    arr.push(v);
    groups.set(v.propertyName, arr);
  }
  const props = [...groups.entries()].map(([name, values], i) => ({ name, values, id: CUSTOM_PROPERTY_IDS[i] as number }));

  // Kartezyen carpim: her deger kombinasyonu icin bir urun (varyasyon yoksa tek urun)
  let combos: ListingVariationDTO[][] = [[]];
  for (const p of props) combos = combos.flatMap((c) => p.values.map((v) => [...c, v]));

  // Fiyat: beden x renk matrisi > varyasyon degeri fiyati > ilan fiyati
  const matrix = new Map(l.priceMatrix.map((m) => [priceMatrixKey(m.keys), m]));
  const priceOf = (combo: ListingVariationDTO[]): number => {
    const fromMatrix = matrix.get(priceMatrixKey(combo.map((v) => v.value)))?.priceCents;
    return fromMatrix ?? combo.map((v) => v.price).find((p) => p != null) ?? l.price;
  };
  const comboPrices = combos.map(priceOf);
  // Kombinasyon etkin mi: matris enabled !== false VE tum degerlerin kendi isEnabled'i acik
  const enabledOf = (combo: ListingVariationDTO[]): boolean =>
    matrix.get(priceMatrixKey(combo.map((v) => v.value)))?.enabled !== false && combo.every((v) => v.isEnabled);

  let priceOn: number[];
  if (l.priceVaryOn == null) {
    // Eski ilan (kip yok): bir ozellik fiyati degistirir mi — yalnizca o ozellik farkli olan iki urunun fiyati farkliysa.
    priceOn = props
      .filter((_, pi) =>
        combos.some((a, ai) =>
          combos.some(
            (b, bi) =>
              ai < bi &&
              a.every((v, k) => (k === pi ? v.value !== b[k].value : v.value === b[k].value)) &&
              comboPrices[ai] !== comboPrices[bi],
          ),
        ),
      )
      .map((p) => p.id);
  } else {
    // Acik kip: price_on_property kipten gelir; urun fiyatlari kiple tutarli olmali (aksi halde Etsy reddeder).
    const idx = modePropIndices(l.priceVaryOn, props, opts);
    const seen = new Map<string, number>();
    for (let ci = 0; ci < combos.length; ci++) {
      const k = idx.map((i) => combos[ci][i].value).join("\u0001");
      const first = seen.get(k);
      if (first === undefined) {
        seen.set(k, ci);
        continue;
      }
      if (comboPrices[first] !== comboPrices[ci]) {
        const label = (c: ListingVariationDTO[]) => c.map((v) => v.value).join(" / ");
        throw new SyncError(
          `Fiyat kipi "${PRICE_VARY_LABELS[l.priceVaryOn]}" ile fiyatlar tutarsız: "${label(combos[first])}" (${usd(comboPrices[first])}) ` +
            `ve "${label(combos[ci])}" (${usd(comboPrices[ci])}) aynı fiyatta olmalı.`,
        );
      }
    }
    priceOn = idx.map((i) => props[i].id);
  }
  const qtyOn = props.filter((p) => p.values.some((v) => v.quantity != null)).map((p) => p.id);
  const skuOn = props.filter((p) => p.values.some((v) => v.sku)).map((p) => p.id);
  const allIds = props.map((p) => p.id);
  const [priceOnN, qtyOnN, skuOnN] = normalizeOnProperty([priceOn, qtyOn, skuOn], allIds);

  const products = combos.map((combo, ci) => {
    const qty = combo.map((v) => v.quantity).find((q) => q != null) ?? l.quantity;
    const sku = combo.map((v) => v.sku).find(Boolean) ?? l.sku ?? "";
    return {
      sku,
      property_values: combo.map((v, i) => ({
        property_id: props[i].id,
        property_name: props[i].name,
        value_ids: [] as number[],
        values: [v.value],
        scale_id: null,
      })),
      offerings: [
        {
          price: fromCents(comboPrices[ci]),
          quantity: qty,
          is_enabled: enabledOf(combo),
          readiness_state_id: readinessStateId,
        },
      ],
    };
  });

  return {
    products,
    price_on_property: priceOnN,
    quantity_on_property: qtyOnN,
    sku_on_property: skuOnN,
    // Hazirlik suresi ilan duzeyinde: hicbir ozellige bagli degil
    readiness_state_on_property: [],
  };
}

/** Olusturma istegindeki "en dusuk fiyat" (dolar). */
export function minOfferingPrice(inv: UpdateInventoryInput): number {
  return Math.min(...inv.products.flatMap((p) => p.offerings.map((o) => o.price)));
}
