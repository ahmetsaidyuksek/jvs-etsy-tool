// Etsy envanter govdesi (updateListingInventory). Saf; "server-only" yok.
// Fiyat, adet ve SKU HER ZAMAN envanterle gider (varyasyonsuz ilanda da: tek urun, property_values bos).
// Kaynak: OpenAPI updateListingInventory + "Listings Tutorial" (ozel varyasyon: property_id 513/514, value_ids [],
// property_name, scale_id null; readiness_state_id her teklifte zorunlu anahtar, listing duzeyinde ise hepsinde ayni).
// UCUNCU VARYASYON (Etsy "Third Variation Tutorial"): 3 ozellik yalnizca updateListingInventory'ye `max_variations_supported=3`
// sorgu parametresi eklenirse kabul edilir (bkz. requests.ts); price/quantity/sku/readiness_state *_on_property listeleri
// SIFIR, BIR ya da TUM ozellikleri icermeli (3 ozellikte 2 olamaz: "unsupported number of property IDs").
// Urun siniri: 3 varyasyonda 2500; herhangi bir *_on_property TUM ozellikleri iceriyorsa 400.
import type { UpdateInventoryInput } from "@/lib/etsy/types";
import {
  PRICE_VARY_LABELS,
  fromCents,
  priceMatrixKey,
  type ListingDTO,
  type ListingVariationDTO,
  type PriceVaryOn,
} from "@/lib/listing-types";
import { productCap } from "@/lib/variations/limits";
import { SyncError } from "./errors";

/** Etsy'de ozel (custom) varyasyon ozellikleri icin sabit ozellik kimlikleri (Etsy Listings Tutorial: 513, 514 ve 516). */
export const CUSTOM_PROPERTY_IDS = [513, 514, 516] as const;
/** Bu sayida (3) ozellik varsa updateListingInventory'ye `max_variations_supported=3` eklenir. */
export const THIRD_VARIATION_PARAM = "3";

/**
 * *_on_property kurallarini saglar: (1) biri tum ozellikleri iceriyorsa bos olmayan digerleri de tumunu icerir;
 * (2) 3 ozellikte listeler 0, 1 ya da 3 ozellik icerir (2 -> tumune yukseltilir; Etsy 2'yi reddeder).
 */
export function normalizeOnProperty(lists: number[][], allIds: number[]): number[][] {
  const n = allIds.length;
  const anyFull = n > 0 && lists.some((l) => l.length === n);
  return lists.map((l) => {
    if (l.length === 0) return [];
    if (anyFull || (n >= 3 && l.length > 1 && l.length < n)) return [...allIds];
    return l;
  });
}

/** Envanterdeki en fazla varyasyon sayisi (urunlerin property_values uzunlugu). */
export function inventoryVariationCount(inv: Pick<UpdateInventoryInput, "products">): number {
  return inv.products.reduce((m, p) => Math.max(m, p.property_values.length), 0);
}

/** Urun siniri: 3 varyasyonda 2500, herhangi bir *_on_property TUM ozellikleri iceriyorsa (ve <3 varyasyonda) 400. */
export function inventoryProductCap(inv: UpdateInventoryInput): number {
  const n = inventoryVariationCount(inv);
  const onAll = [inv.price_on_property, inv.quantity_on_property, inv.sku_on_property, inv.readiness_state_on_property].some(
    (l) => n > 0 && (l?.length ?? 0) === n,
  );
  return productCap(n, onAll);
}

/** Ozellik adlari (profilin sizeName/colorName). Verilmezse konuma/ada gore tahmin edilir. */
export type InventoryOpts = { sizePropertyName?: string; colorPropertyName?: string };

type AxisProp = { name: string };

/**
 * Hangi varyasyon ozelligi "beden", hangisi "renk": ilanda bu bilgi saklanmaz; varyasyon gruplari profildeki
 * sirayla (1. beden, 2. renk) yazilir. Sira: (1) opts adlari verildiyse ada gore (buyuk/kucuk harf duyarsiz),
 * (2) iki ya da uc ozellik varsa 1. = beden, 2. = renk (3. ozellik ne beden ne renk sayilir), (3) tek ozellik varsa adi renk/color/colour icerirse renk, aksi halde beden.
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

/**
 * Kipin fiyat degistirdigi ozellik dizinleri. Tek ozellikte (eksen eslesmese de) her degisken kip o ozelligi secer.
 * size/color: identifyAxes ile (ad/konum); both = TUM ozellikler; variation:2 = 3. ozellik.
 */
function modePropIndices(mode: PriceVaryOn, props: readonly AxisProp[], opts: InventoryOpts): number[] {
  if (mode === "none") return [];
  if (mode === "both") return props.map((_, i) => i);
  if (mode === "variation:2") return props.length > 2 ? [2] : props.map((_, i) => i);
  const axes = identifyAxes(props, opts);
  const single = props.length === 1 ? 0 : undefined;
  const i = (mode === "size" ? axes.size : axes.color) ?? single;
  return i === undefined ? [] : [i];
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
