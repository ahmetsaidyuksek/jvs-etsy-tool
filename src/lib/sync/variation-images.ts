// Etsy varyasyon gorselleri (renk -> ilan gorseli) eslemesi. SAF; "server-only" yok.
// Etsy updateVariationImages: tek ozellik (property_id), tekrarsiz (property_id, value_id) cifti, image_id ilanin gorselidir;
// istek mevcut varyasyon gorsellerini TAMAMEN degistirir. value_id'ler envanter guncellendikten sonra getListingInventory'den gelir.
import { colorKey } from "@/lib/mockup-library/types";

/** Bir ilan gorseli: hangi renge ait oldugu (mockup'tan uretildiyse), Etsy/yer tutucu kimligi ve sirasi. */
export type ColorImage = { colorValue: string | null; imageRef: string | null; rank: number };

export type PropValue = { propertyId: number; propertyName: string; value: string; valueId: number | null };

type InvProduct = {
  is_deleted?: boolean;
  property_values: { property_id: number; property_name?: string; value_ids?: number[]; values?: string[] }[];
};

/** Envanter urunlerindeki (silinmemis) ozellik degerleri; (ozellik, deger) tekrarsiz. value_ids'te kimlik yoksa valueId null. */
export function collectPropertyValues(products: readonly InvProduct[]): PropValue[] {
  const out: PropValue[] = [];
  for (const p of products) {
    if (p.is_deleted) continue;
    for (const pv of p.property_values) {
      const value = pv.values?.[0];
      if (value === undefined) continue;
      const valueId = pv.value_ids?.[0] ?? null;
      const existing = out.find((o) => o.propertyId === pv.property_id && colorKey(o.value) === colorKey(value));
      if (existing) {
        if (existing.valueId == null && valueId != null) existing.valueId = valueId;
        continue;
      }
      out.push({ propertyId: pv.property_id, propertyName: pv.property_name ?? "", value, valueId });
    }
  }
  return out;
}

/** Her renk icin ILK (en kucuk sirali) gorsel. Rengi ya da kimligi olmayan gorseller atlanir. Anahtar: colorKey. */
export function firstImagePerColor(images: readonly ColorImage[]): Map<string, { color: string; imageRef: string; rank: number }> {
  const out = new Map<string, { color: string; imageRef: string; rank: number }>();
  for (const img of [...images].sort((a, b) => a.rank - b.rank)) {
    if (!img.colorValue || !img.imageRef) continue;
    const k = colorKey(img.colorValue);
    if (!out.has(k)) out.set(k, { color: img.colorValue, imageRef: img.imageRef, rank: img.rank });
  }
  return out;
}

export type VariationImageEntry = {
  color: string;
  /** Etsy'deki deger metni (buyuk/kucuk harfi envanterdeki gibi) */
  value: string;
  valueId: number | null;
  imageRef: string;
  imageRank: number;
};

export type VariationImagePlan = {
  propertyId: number | null;
  propertyName: string | null;
  entries: VariationImageEntry[];
  /** Gorseli olan ama envanterde karsiligi bulunmayan renkler */
  unmatched: string[];
};

/**
 * Gorsellerin renklerini en cok eslesen ozellige baglar (beden/renk ekseni tahminine gerek yok; esitlikte adinda renk/color gecen secilir),
 * her renk icin ilk gorseli secer. Gorseli olmayan renkler sessizce atlanir (girdi vermez).
 */
export function planVariationImages(images: readonly ColorImage[], propValues: readonly PropValue[]): VariationImagePlan {
  const colorImages = firstImagePerColor(images);
  if (colorImages.size === 0) return { propertyId: null, propertyName: null, entries: [], unmatched: [] };

  const byProp = new Map<number, PropValue[]>();
  for (const pv of propValues) byProp.set(pv.propertyId, [...(byProp.get(pv.propertyId) ?? []), pv]);
  let best: { id: number; name: string; hits: number; colorish: boolean } | null = null;
  for (const [id, list] of byProp) {
    const keys = new Set(list.map((v) => colorKey(v.value)));
    const hits = [...colorImages.keys()].filter((k) => keys.has(k)).length;
    if (hits === 0) continue;
    const name = list[0].propertyName;
    const cand = { id, name, hits, colorish: /colou?r|renk/i.test(name) };
    if (!best || cand.hits > best.hits || (cand.hits === best.hits && cand.colorish && !best.colorish)) best = cand;
  }
  if (!best) return { propertyId: null, propertyName: null, entries: [], unmatched: [...colorImages.values()].map((c) => c.color) };

  const values = new Map((byProp.get(best.id) ?? []).map((v) => [colorKey(v.value), v]));
  const entries: VariationImageEntry[] = [];
  const unmatched: string[] = [];
  // Cikti sirasi: ozellik degerlerinin envanterdeki sirasi
  for (const [k, v] of values) {
    const img = colorImages.get(k);
    if (img) entries.push({ color: img.color, value: v.value, valueId: v.valueId, imageRef: img.imageRef, imageRank: img.rank });
  }
  for (const [k, img] of colorImages) if (!values.has(k)) unmatched.push(img.color);
  return { propertyId: best.id, propertyName: best.name, entries, unmatched };
}

export type VariationImageItem = { property_id: number; value_id: number; image_id: number };

/**
 * Gercek istek govdesi ogeleri: value_id ya da image_id sayisal olmayan girdiler (kimligi bulunamayanlar) atlanir; ayni value tekrari
 * uretilmez. `skipped`: atlanan renkler.
 */
export function toVariationImageItems(plan: VariationImagePlan): { items: VariationImageItem[]; skipped: string[] } {
  const items: VariationImageItem[] = [];
  const skipped: string[] = [];
  const seen = new Set<number>();
  for (const e of plan.entries) {
    const image = Number(e.imageRef);
    if (plan.propertyId == null || e.valueId == null || !Number.isInteger(image) || image < 1 || seen.has(e.valueId)) {
      skipped.push(e.color);
      continue;
    }
    seen.add(e.valueId);
    items.push({ property_id: plan.propertyId, value_id: e.valueId, image_id: image });
  }
  return { items, skipped };
}

/** Deneme/activity metni: "Black → görsel 3". */
export function describeVariationImages(plan: VariationImagePlan): string[] {
  return plan.entries.map((e) => `${e.color} → image ${e.imageRank}`);
}
