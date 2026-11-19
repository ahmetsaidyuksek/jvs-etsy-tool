// Genel (generic) varyasyon modeli: bir profilde 1-3 varyasyon ozelligi (Etsy'nin ucuncu varyasyon destegi).
// Saf tipler ve sabitler; "server-only" yok (istemci ve sunucuda kullanilir). Tum tutarlar SENT.
//
// Terimler
//  - varyasyon (variation): ad + sirali degerler (ornegin "Size": S, M, L). En fazla 3, her birinde en az 1 deger.
//  - grup: deger metni "Grup / Deger" biciminde ise (ornegin "Short Sleeve / S") grup = " / " oncesi. Etsy'ye metnin
//    TAMAMI gonderilir; gruplar yalnizca arayuzde ve toplu fiyat girisinde turetilir.
//  - renk varyasyonu: en fazla BIR varyasyon isColor=true; degerleri ton (light|dark) tasir (murekkep uyumu).
//  - kombinasyon: her varyasyondan bir deger (N'li anahtar); "keys" varyasyon sirasiyla degerlerdir.
//  - fiyat kipi (PriceMode): "none" | "variation:<i>" | "all"; null = eski (kayitli kip yok) davranis.
//    <i>, modeldeki varyasyon dizisindeki konumdur (0 tabanli).

export const MAX_VARIATIONS = 3;
export const SHADES = ["light", "dark"] as const;
export type Shade = (typeof SHADES)[number];

/** Ayrac: "Grup / Deger". */
export const GROUP_SEP = " / ";

export type VariationValue = {
  value: string;
  /** Yalnizca renk varyasyonunda anlamli; yoksa "light" sayilir */
  shade?: Shade;
  /** Bu degerin kendi satis fiyati (sent); yoksa/null ise ust duzey (grup/baz) */
  priceCents?: number | null;
  /** Bu degerin kendi uretim maliyeti (sent) */
  costCents?: number | null;
};

export type GroupPrice = { group: string; priceCents: number | null; costCents: number | null };

export type Variation = {
  name: string;
  isColor: boolean;
  values: VariationValue[];
  /** Bu varyasyonun grup duzeyindeki fiyat/maliyetleri */
  groupPrices: GroupPrice[];
};

/** Kombinasyon ayari. keys.length = varyasyon sayisi. enabled:false = kombinasyon sunulmaz (Etsy is_enabled:false). */
export type ComboOverride = {
  keys: string[];
  priceCents: number | null;
  costCents: number | null;
  enabled?: false;
};

export type PriceMode = "none" | "all" | `variation:${number}`;

export type VariationModel = {
  variations: Variation[];
  /** null = eski davranis: kombinasyon > (renk olmayan ilk varyasyonun) deger fiyati > baz (grup/renk fiyatlari yok sayilir) */
  priceMode: PriceMode | null;
  combos: ComboOverride[];
};

export type BasePrice = { priceCents: number; costCents: number | null };

export const EMPTY_MODEL: VariationModel = { variations: [], priceMode: null, combos: [] };
