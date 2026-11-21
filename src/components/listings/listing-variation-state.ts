// Ilan formunun varyasyon durumu (saf; React yok). Profil formundaki genel duzenleyicinin (VarForm) uzerine kurulur:
//   VarForm  : varyasyonlar (1-3), degerler/gruplar, fiyat kipi, kombinasyon fiyat/aci-kapali (dolar metinleri)
//   extras   : deger basina adet/SKU (profil formunda yok; ilanda satir basina saklanir) — deger satiri anahtarina (VRow.key) bagli
//   touched  : kullanici varyasyon/fiyat/kombinasyonu degistirdi mi; degismediyse kayit ilk yuklenen satirlari AYNEN geri yazar
// Depolama degismez: ListingVariation satirlari + priceMatrix + priceVaryOn (bkz. src/lib/variations/listing.ts).
import { SKU_MAX, charCount, validateQuantity } from "@/lib/etsy/limits";
import type { ListingDTO, PriceMatrixEntry } from "@/lib/listing-types";
import type { VaryOnAlias } from "@/lib/variations/alias";
import { validateModel } from "@/lib/variations/limits";
import { listingToModel, modelToListingParts, type ListingParts } from "@/lib/variations/listing";
import { formFromModel, formToModel, type VarForm } from "@/components/profiles/variation-state";

export type VarExtra = { quantity: string; sku: string };

/** Yuklendigi haliyle ilan satiri (dokunulmadiysa aynen geri yazilir). */
export type OriginalRow = {
  propertyName: string;
  value: string;
  price: number | null;
  quantity: number | null;
  sku: string | null;
  isEnabled: boolean;
};

export type ListingVarState = {
  form: VarForm;
  /** Anahtar: deger satiri anahtari (VRow.key) */
  extras: Record<string, VarExtra>;
  touched: boolean;
  original: OriginalRow[];
};

type ListingLike = Pick<ListingDTO, "variations" | "priceMatrix" | "priceVaryOn" | "price">;

export function initialVarState(l: ListingLike): ListingVarState {
  const rows = l.variations;
  const model = listingToModel({
    rows: rows.map((r) => ({ propertyName: r.propertyName, value: r.value, price: r.price, isEnabled: r.isEnabled })),
    priceMatrix: l.priceMatrix,
    priceVaryOn: l.priceVaryOn,
    priceCents: l.price,
  });
  const form = formFromModel(model, model.priceMode ?? "none");
  const extras: Record<string, VarExtra> = {};
  form.vars.forEach((v) => {
    for (const r of v.rows) {
      const src = rows.find((x) => x.propertyName.trim() === v.name && x.value.trim() === r.value && (x.quantity != null || x.sku));
      if (src) extras[r.key] = { quantity: src.quantity == null ? "" : String(src.quantity), sku: src.sku ?? "" };
    }
  });
  return {
    form,
    extras,
    touched: false,
    original: rows.map((r) => ({
      propertyName: r.propertyName,
      value: r.value,
      price: r.price,
      quantity: r.quantity,
      sku: r.sku,
      isEnabled: r.isEnabled,
    })),
  };
}

export function emptyVarState(): ListingVarState {
  return { form: { vars: [], mode: "none", combos: {} }, extras: {}, touched: false, original: [] };
}

const toNum = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export type ListingVarSave = {
  rows: { propertyName: string; value: string; price: number | null; quantity: number | null; sku: string | null; isEnabled: boolean }[];
  /** Yalnizca dokunulduysa (dokunulmadiysa sunucudaki saklanan kalir) */
  pricing: { priceVaryOn: VaryOnAlias | null; priceMatrix: PriceMatrixEntry[] } | null;
  parts: ListingParts;
};

/** Kayit parcalari. basePriceCents: ilan fiyati (sent; gecersizse 2000 varsayilir). */
export function varStateForSave(s: ListingVarState, basePriceCents: number | null): ListingVarSave {
  const parts = modelToListingParts(formToModel(s.form), basePriceCents ?? 2000);
  if (!s.touched) {
    return { rows: s.original.map((r) => ({ ...r })), pricing: null, parts };
  }
  // Deger satir fiyati: matris her kombinasyonu kapsadigi icin etkisizdir; yalnizca yuklenen deger korunur (gereksiz "elle duzenlendi" kilidi olusmasin)
  const keepPrice = (name: string, value: string): number | null =>
    s.original.find((o) => o.propertyName.trim() === name && o.value.trim() === value)?.price ?? null;
  const rows: ListingVarSave["rows"] = [];
  for (const v of s.form.vars) {
    for (const r of v.rows) {
      const value = r.value.trim();
      if (!value) continue;
      const x = s.extras[r.key];
      rows.push({
        propertyName: v.name.trim(),
        value,
        price: keepPrice(v.name.trim(), value),
        quantity: x ? toNum(x.quantity) : null,
        sku: x?.sku.trim() || null,
        isEnabled: true,
      });
    }
  }
  return { rows, pricing: { priceVaryOn: parts.priceVaryOn, priceMatrix: parts.priceMatrix }, parts };
}

/** Deger basina adet/SKU hatalari (anahtar -> mesaj). */
export function extrasErrors(s: ListingVarState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const v of s.form.vars) {
    for (const r of v.rows) {
      const x = s.extras[r.key];
      if (!x) continue;
      if (x.quantity.trim() !== "") {
        const q = validateQuantity(toNum(x.quantity), "Stok");
        if (q) out[r.key] = `${v.name.trim()} / ${r.value.trim()}: ${q}`;
      }
      if (!out[r.key] && charCount(x.sku.trim()) > SKU_MAX) out[r.key] = `${v.name.trim()} / ${r.value.trim()}: SKU en fazla ${SKU_MAX} karakter olabilir`;
    }
  }
  return out;
}

/** Varyasyon durumunun ilk hatasi (Turkce); yok ise null. Dokunulmadiysa denetlenmez (kayitli veri sunucuda zaten dogrulanir). */
export function varStateProblem(s: ListingVarState): string | null {
  if (!s.touched) return null;
  const model = formToModel(s.form);
  const err = validateModel(model);
  if (err) return err;
  return Object.values(extrasErrors(s))[0] ?? null;
}

/** Deger kumesi degistiginde ekstra kayitlarindan olmayan satirlari atar. */
export function pruneExtras(s: ListingVarState): ListingVarState {
  const keys = new Set(s.form.vars.flatMap((v) => v.rows.map((r) => r.key)));
  const extras = Object.fromEntries(Object.entries(s.extras).filter(([k]) => keys.has(k)));
  return Object.keys(extras).length === Object.keys(s.extras).length ? s : { ...s, extras };
}

export function setExtra(s: ListingVarState, rowKey: string, patch: Partial<VarExtra>): ListingVarState {
  const cur = s.extras[rowKey] ?? { quantity: "", sku: "" };
  const next = { ...cur, ...patch };
  const extras = { ...s.extras };
  if (next.quantity.trim() === "" && next.sku.trim() === "") delete extras[rowKey];
  else extras[rowKey] = next;
  return { ...s, extras, touched: true };
}

/** Formu degistirir ve dokunuldu isaretler. */
export function updateVarForm(s: ListingVarState, fn: (f: VarForm) => VarForm): ListingVarState {
  return pruneExtras({ ...s, form: fn(s.form), touched: true });
}
