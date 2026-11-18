// Etsy envanter govdesi (updateListingInventory). Saf; "server-only" yok.
// Fiyat, adet ve SKU HER ZAMAN envanterle gider (varyasyonsuz ilanda da: tek urun, property_values bos).
// Kaynak: OpenAPI updateListingInventory + "Listings Tutorial" (ozel varyasyon: property_id 513/514, value_ids [],
// property_name, scale_id null; *_on_property kurali: bir liste TUM ozellikleri iceriyorsa digerleri bos ya da
// tum ozellikleri icermeli; readiness_state_id her teklifte zorunlu anahtar, listing duzeyinde ise hepsinde ayni).
import type { UpdateInventoryInput } from "@/lib/etsy/types";
import { fromCents, priceMatrixKey, type ListingDTO, type ListingVariationDTO } from "@/lib/listing-types";

/** Etsy'de ozel (custom) varyasyon ozellikleri icin sabit ozellik kimlikleri (3. = 516, kullanilmiyor). */
export const CUSTOM_PROPERTY_IDS = [513, 514] as const;

/** *_on_property kuralini saglar: biri tum ozellikleri iceriyorsa bos olmayan digerleri de tumunu icerir. */
export function normalizeOnProperty(lists: number[][], allIds: number[]): number[][] {
  const anyFull = allIds.length > 0 && lists.some((l) => l.length === allIds.length);
  return lists.map((l) => (l.length === 0 ? [] : anyFull ? [...allIds] : l));
}

export function buildInventory(l: ListingDTO, readinessStateId: number | null): UpdateInventoryInput {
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
  const matrix = new Map(l.priceMatrix.map((m) => [priceMatrixKey(m.keys), m.priceCents]));
  const priceOf = (combo: ListingVariationDTO[]): number => {
    const fromMatrix = matrix.get(priceMatrixKey(combo.map((v) => v.value)));
    return fromMatrix ?? combo.map((v) => v.price).find((p) => p != null) ?? l.price;
  };
  const comboPrices = combos.map(priceOf);
  // Bir ozellik fiyati degistirir mi: yalnizca o ozellik farkli olan iki urunun fiyati farkliysa.
  const priceOn = props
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
          is_enabled: combo.every((v) => v.isEnabled),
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
