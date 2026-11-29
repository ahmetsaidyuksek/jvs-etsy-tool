// Profil ice/disa aktarma sutunlari ve donusumler. Client ve server tarafinda kullanilir.
// Bir satir = bir profil; "name" ile upsert yapilir. Hucre degerleri her zaman metindir.
import {
  formatBool,
  formatList,
  parseBool,
  parseList,
  parseNumber,
} from "@/lib/bulk/columns";
import { DIMENSION_UNITS, WEIGHT_UNITS, WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { personalizationQuestionSchema } from "@/lib/personalization";
import { legacyGroupOf } from "@/lib/variations/legacy-groups";
import type { PriceMode, VariationModel } from "@/lib/variations/types";
import { PRICE_VARY_ON } from "@/lib/listing-types";
import { profileInputSchema, type ColorOption, type ProfileDTO, type ProfileInput } from "./types";

export type ProfileColumn = {
  key: string;
  required: boolean;
  width: number;
  numeric?: boolean;
  /** Rehber sayfasi: Turkce aciklama */
  description: string;
  example: string;
  /** Eski (beden x renk) biçim sütunu: içe aktarmada okunur, dışa aktarma/şablon/Rehber'de yer almaz */
  legacy?: boolean;
};

/** ESKİ dosyalar için: grup fiyat/maliyet sütunları (içe aktarmada okunur, fiyatlar değerlere indirilir; dışa aktarmada yoktur). */
function legacyGroupColumns<const I extends 1 | 2 | 3>(i: I) {
  return [
    { key: `variation_${i}_group_prices`, legacy: true, required: false, width: 34, description: `ESKİ biçim: ${i}. varyasyonun grup fiyatları (dolar): grup=fiyat, noktalı virgülle ayrılır. Grup özelliği kaldırıldı; içe aktarmada fiyat, grubun fiyatı boş olan değerlerine yazılır (yalnızca fiyat kipi bu varyasyona/tümüne göreyse).`, example: "" },
    { key: `variation_${i}_group_costs`, legacy: true, required: false, width: 34, description: `ESKİ biçim: ${i}. varyasyonun grup üretim maliyetleri (dolar): grup=maliyet; fiyatlarla aynı şekilde değerlere indirilir.`, example: "" },
  ] as const;
}

/** Genel varyasyon sütunları (1-3). Dosyada varyasyon sırası = sütun numarası; fiyat kipi dosyada 1 tabanlıdır. */
function variationColumns<const I extends 1 | 2 | 3>(i: I) {
  const ord = `${i}.`;
  return [
    { key: `variation_${i}_name`, required: false, width: 16, description: `${ord} varyasyonun adı (Etsy özellik adı, en fazla 20 karakter), ör. Size, Color, Style.${i === 1 ? " Varyasyonsuz profil için üç varyasyonu da boş bırakın." : ""}`, example: i === 1 ? "Size" : i === 2 ? "Color" : "Style" },
    { key: `variation_${i}_values`, required: false, width: 34, description: `${ord} varyasyonun değerleri, virgülle ve sırayla (en fazla 70; her biri en fazla 20 karakter, parantez yok).`, example: i === 1 ? "S, M, L, XL, 2XL" : i === 2 ? "Black, White, Navy" : "Tee, Hoodie" },
    { key: `variation_${i}_is_color`, required: false, width: 14, description: `${ord} varyasyon renk mi? TRUE veya FALSE (boşsa FALSE). En fazla bir varyasyon renk olabilir; renk değerlerinin tonu (açık/koyu) mürekkep uyumunu belirler.`, example: i === 2 ? "TRUE" : "FALSE" },
    { key: `variation_${i}_shades`, required: false, width: 24, description: `Yalnızca renk varyasyonunda: ${ord} varyasyonun değerlerine sırayla karşılık gelen tonlar (light = açık kıyafet, dark = koyu kıyafet). Boş = light.`, example: i === 2 ? "dark, light, dark" : "" },
    { key: `variation_${i}_value_prices`, required: false, width: 30, description: `${ord} varyasyonun değerlerine sırayla karşılık gelen satış fiyatları (dolar, boş girdiye izin verilir: "24.99, , 27.99"). Boş değer baz fiyatı kullanır.`, example: i === 1 ? "24.99, 24.99, 27.99" : "" },
    { key: `variation_${i}_value_costs`, required: false, width: 30, description: `${ord} varyasyonun değerlerine sırayla karşılık gelen üretim maliyetleri (dolar; boş girdiye izin verilir).`, example: i === 1 ? "11.50, 11.50, 13.00" : "" },
  ] as const;
}

export const PROFILE_COLUMNS = [
  { key: "name", required: true, width: 28, description: "Profilin benzersiz adı. Aynı adla bir profil varsa güncellenir, yoksa yenisi oluşturulur.", example: "Comfort Colors Tişört" },
  { key: "description", required: true, width: 50, description: "Ürün açıklaması (İngilizce). Şablon kodları kullanılabilir ({sku}, {title}, {section}, {designs}, {colors}, {sizes}, {price}, {min_price}); Etsy'ye gönderilirken ilanın verisiyle değişir. En fazla 13000 karakter.", example: "Soft garment-dyed tee featuring the {sku} design." },
  { key: "price", required: true, width: 10, numeric: true, description: "Baz satış fiyatı (dolar, 0.20 - 50,000). Bedenin kendi fiyatı yoksa bu kullanılır.", example: "24.99" },
  { key: "quantity", required: false, width: 10, numeric: true, description: "Stok adedi (1-999). Boşsa 999.", example: "999" },
  ...variationColumns(1),
  ...variationColumns(2),
  ...variationColumns(3),
  ...legacyGroupColumns(1),
  ...legacyGroupColumns(2),
  ...legacyGroupColumns(3),
  { key: "size_name", legacy: true, required: false, width: 14, description: "Beden varyasyonunun adı. Boşsa Size.", example: "Size" },
  { key: "sizes", legacy: true, required: false, width: 30, description: "Virgülle ayrılmış beden listesi, sırayla (en fazla 30; her biri en fazla 20 karakter, parantez yok).", example: "S, M, L, XL, 2XL" },
  { key: "size_prices", legacy: true, required: false, width: 30, description: "Bedenlere sırayla karşılık gelen fiyatlar (dolar). Boş bırakılan beden baz fiyatı kullanır. Ondalık için nokta kullanın.", example: "24.99, 24.99, 24.99, 24.99, 27.99" },
  { key: "size_costs", legacy: true, required: false, width: 30, description: "Bedenlere sırayla karşılık gelen üretim maliyetleri (dolar). Boş bırakılan beden base_cost kullanır.", example: "11.50, 11.50, 11.50, 11.50, 13.00" },
  { key: "color_name", legacy: true, required: false, width: 14, description: "Renk varyasyonunun adı. Boşsa Color.", example: "Color" },
  { key: "light_colors", legacy: true, required: false, width: 40, description: "Virgülle ayrılmış AÇIK renkli kıyafetler (her biri en fazla 20 karakter, parantez yok). Koyu mürekkepli tasarımlar yalnızca bunlara basılır.", example: "White, Ivory, Butter" },
  { key: "dark_colors", legacy: true, required: false, width: 40, description: "Virgülle ayrılmış KOYU renkli kıyafetler (her biri en fazla 20 karakter, parantez yok). Açık mürekkepli tasarımlar yalnızca bunlara basılır.", example: "Black, Navy, Forest Green" },
  { key: "taxonomy_id", required: false, width: 12, numeric: true, description: "Etsy kategori (taxonomy) ID'si. Boşsa Ayarlar'daki varsayılan kullanılır.", example: "1063" },
  { key: "shipping_profile_id", required: false, width: 18, description: "Etsy kargo profili ID'si. Boşsa Ayarlar'daki varsayılan kullanılır.", example: "123456789" },
  { key: "return_policy_id", required: false, width: 18, description: "Etsy iade politikası ID'si. Boşsa Ayarlar'daki varsayılan kullanılır.", example: "987654321" },
  { key: "readiness_state_id", required: false, width: 18, description: "Etsy hazırlık süresi (processing profile) ID'si. Boşsa Ayarlar'daki varsayılan kullanılır.", example: "555555555" },
  { key: "production_partner_ids", required: false, width: 22, description: "Virgülle ayrılmış Etsy üretim ortağı ID'leri.", example: "111, 222" },
  { key: "materials", required: false, width: 24, description: "Virgülle ayrılmış malzemeler (en fazla 13, her biri en fazla 45 karakter; yalnızca harf, rakam, boşluk — '100% cotton' yerine 'cotton').", example: "cotton, ink" },
  { key: "who_made", required: false, width: 14, description: `Kim yaptı. Boşsa i_did. Seçenekler: ${WHO_MADE.join(", ")}.`, example: "i_did" },
  { key: "when_made", required: false, width: 16, description: "Ne zaman yapıldı. Boşsa made_to_order. Seçenekler: made_to_order, 2020_2026, 2010_2019, 2007_2009, before_2007, 2000_2006, 1990s, ... before_1700.", example: "made_to_order" },
  { key: "is_digital", required: false, width: 12, description: "Dijital ürün mü? TRUE veya FALSE. Boşsa FALSE.", example: "FALSE" },
  { key: "tags", required: false, width: 30, description: "Virgülle ayrılmış profil etiket kütüphanesi (en fazla 13, her biri en fazla 20 karakter; harf, rakam, boşluk, tire ve kesme işareti). Yeni taslak ilanlara bölüm etiketlerinden sonra eklenir.", example: "t-shirt, gift, funny" },
  { key: "styles", required: false, width: 20, description: "Virgülle ayrılmış stiller (en fazla 2, her biri en fazla 45 karakter; yalnızca harf, rakam, boşluk).", example: "Casual, Vintage" },
  { key: "is_supply", required: false, width: 12, description: "Malzeme/ekipman mi (supply)? TRUE veya FALSE. Boşsa FALSE.", example: "FALSE" },
  { key: "item_weight", required: false, width: 12, numeric: true, description: "Ürün ağırlığı. item_weight_unit ile birlikte girilir.", example: "6" },
  { key: "item_weight_unit", required: false, width: 14, description: `Ağırlık birimi. Seçenekler: ${WEIGHT_UNITS.join(", ")}.`, example: "oz" },
  { key: "item_length", required: false, width: 12, numeric: true, description: "Ürün uzunluğu. item_dimensions_unit ile birlikte girilir.", example: "28" },
  { key: "item_width", required: false, width: 12, numeric: true, description: "Ürün genişliği.", example: "20" },
  { key: "item_height", required: false, width: 12, numeric: true, description: "Ürün yüksekliği.", example: "1" },
  { key: "item_dimensions_unit", required: false, width: 16, description: `Boyut birimi. Seçenekler: ${DIMENSION_UNITS.join(", ")}.`, example: "in" },
  { key: "should_auto_renew", required: false, width: 14, description: "Süresi dolunca otomatik yenilensin mi? TRUE veya FALSE. Boşsa TRUE.", example: "TRUE" },
  { key: "is_taxable", required: false, width: 12, description: "Mağaza vergi oranları uygulansın mı? TRUE veya FALSE. Boşsa TRUE.", example: "TRUE" },
  { key: "personalization_enabled", required: false, width: 16, description: "Kişiselleştirme açık mı? TRUE veya FALSE. Boşsa FALSE.", example: "TRUE" },
  { key: "personalization_required", required: false, width: 16, description: "Ana metin kutusu zorunlu mu? TRUE veya FALSE.", example: "FALSE" },
  { key: "personalization_instructions", required: false, width: 36, description: "Alıcıya yönerge (en fazla 120 karakter).", example: "Enter the name to print" },
  { key: "personalization_char_limit", required: false, width: 14, numeric: true, description: "Ana metin kutusu karakter sınırı (1-1024). Boşsa 256.", example: "256" },
  { key: "personalization_questions", required: false, width: 40, description: 'Ek sorular (en fazla 3) JSON dizisi: [{"type":"dropdown","text":"Font","options":["Arial","Times"],"required":true}]. type: text_input, dropdown, unlabeled_upload, labeled_upload.', example: "[]" },
  { key: "attributes", required: false, width: 40, description: 'Kategori özellikleri JSON dizisi (formdan dışa aktarılan değeri kullanın): [{"propertyId":1,"name":"Occasion","valueIds":[2],"values":["Birthday"],"scaleId":null}]', example: "[]" },
  { key: "cell_overrides", legacy: true, required: false, width: 40, description: 'ESKİ biçim (isteğe bağlı): hücre fiyat/maliyet JSON dizisi (dolar): [{"size":"2XL","color":"Black","price":29.99,"cost":13.5}]. Yeni dosyalarda cell_prices, cell_costs ve disabled_combos kullanın; dışa aktarma bu sütunu boş yazar.', example: "[]" },
  { key: "price_vary_on", required: false, width: 16, description: "Fiyat neye göre değişir: none (tek fiyat), variation:1 / variation:2 / variation:3 (yalnızca o sıradaki varyasyonun değerine/grubuna göre), all (her kombinasyon ayrı; combo_prices kullanılır), auto (mevcut fiyatlardan çıkar, eski davranış). Boşsa auto. ESKİ dosyalarda (size_name/sizes sütunları) none, size, color, both kullanılır.", example: "variation:1" },
  { key: "group_prices", legacy: true, required: false, width: 36, description: "ESKİ biçim: beden grubu fiyatları (dolar): grup=fiyat, noktalı virgülle ayrılır (grup = beden adında \" / \" öncesi). Grup özelliği kaldırıldı; içe aktarmada fiyat, kendi fiyatı boş olan bedenlere yazılır (yalnızca price_vary_on = size veya both ise).", example: "" },
  { key: "group_costs", legacy: true, required: false, width: 36, description: "ESKİ biçim: beden grubu üretim maliyetleri (dolar): grup=maliyet; fiyatlarla aynı şekilde bedenlere indirilir.", example: "" },
  { key: "color_prices", legacy: true, required: false, width: 36, description: "Renge göre satış fiyatları (dolar): renk=fiyat; noktalı virgülle ayrılır. Sütun yoksa mevcut renk fiyatları korunur.", example: "Black=26.99; White=24.99" },
  { key: "color_costs", legacy: true, required: false, width: 36, description: "Renge göre üretim maliyetleri (dolar): renk=maliyet; noktalı virgülle ayrılır.", example: "Black=12.50" },
  { key: "cell_prices", legacy: true, required: false, width: 44, description: "Beden x renk hücre fiyatları (dolar): beden|renk=fiyat; noktalı virgülle ayrılır. Hücre fiyatı yalnızca price_vary_on = both iken (ya da eski davranışta) kullanılır.", example: "Short Sleeve / M|Black=26.99; Youth / S|White=19.99" },
  { key: "cell_costs", legacy: true, required: false, width: 44, description: "Beden x renk hücre maliyetleri (dolar): beden|renk=maliyet; noktalı virgülle ayrılır.", example: "Short Sleeve / M|Black=12.00" },
  { key: "combo_prices", required: false, width: 44, description: "Kombinasyon fiyatları (dolar): değer1|değer2|değer3=fiyat; noktalı virgülle ayrılır. Değerler varyasyon sırasıyla (1., 2., 3.) yazılır; kombinasyon fiyatı yalnızca price_vary_on = all iken kullanılır.", example: "Short Sleeve / M|Black=26.99; Long Sleeve / S|White=29.99" },
  { key: "combo_costs", required: false, width: 44, description: "Kombinasyon üretim maliyetleri (dolar): değer1|değer2|değer3=maliyet; noktalı virgülle ayrılır.", example: "Short Sleeve / M|Black=12.00" },
  { key: "disabled_combos", required: false, width: 44, description: "Sunulmayan (kapalı) kombinasyonlar: değer1|değer2|değer3; noktalı virgülle ayrılır (varyasyon sırasıyla; eski dosyalarda beden|renk). Etsy'de is_enabled:false olarak gönderilir.", example: "Youth / XS|Black; Youth / XS|Navy" },
  { key: "base_cost", required: false, width: 12, numeric: true, description: "Baz üretim maliyeti (dolar). Kâr hesabında, kendi maliyeti olmayan bedenler için kullanılır.", example: "11.50" },
  { key: "buyer_shipping", required: false, width: 14, numeric: true, description: "Alıcının ödediği kargo ücreti (dolar). Yalnızca Etsy ücret/kâr hesabında kullanılır.", example: "0" },
  { key: "catalog_style", required: false, width: 16, description: "Boş ürün modeli (Katalog model anahtarı, Katalog sayfasındaki adreste ?style=…): ör. cc-1717, cc-1745, gildan-5000, bc-3001, bc-1010. Boşsa model yok. Sütun hiç yoksa mevcut değer korunur. Açıklamadaki {size_chart} {fabric} {brand} {care} kodları bu modelden dolar.", example: "cc-1717" },
  { key: "notes", required: false, width: 30, description: "Kendi notlarınız (Etsy'ye gönderilmez).", example: "Sadece yaz sezonu" },
] as const satisfies readonly ProfileColumn[];

/** Dışa aktarma / şablon / Rehber sütunları (eski biçim sütunları hariç). */
export const PROFILE_EXPORT_COLUMNS = PROFILE_COLUMNS.filter((c) => !("legacy" in c && c.legacy));

export type ProfileColumnKey = (typeof PROFILE_COLUMNS)[number]["key"];
export const PROFILE_COLUMN_KEYS = PROFILE_COLUMNS.map((c) => c.key) as ProfileColumnKey[];
export const PROFILE_REQUIRED_KEYS = PROFILE_COLUMNS.filter((c) => c.required).map((c) => c.key) as ProfileColumnKey[];
/** `absent`: dosyada hic bulunmayan (eski dosya) opsiyonel sutunlar; bunlar "degismesin" demektir. */
export type ProfileRow = Record<ProfileColumnKey, string> & { absent?: readonly ProfileColumnKey[] };

/** Eski dosyalarda olmayabilen sutunlar: yoklugu mevcut profil degerinin korunmasi demektir. */
export const LEGACY_OPTIONAL_KEYS: readonly ProfileColumnKey[] = [
  "catalog_style",
  "variation_1_name",
  "variation_1_values",
  "variation_1_is_color",
  "variation_1_shades",
  "variation_1_value_prices",
  "variation_1_value_costs",
  "variation_1_group_prices",
  "variation_1_group_costs",
  "variation_2_name",
  "variation_2_values",
  "variation_2_is_color",
  "variation_2_shades",
  "variation_2_value_prices",
  "variation_2_value_costs",
  "variation_2_group_prices",
  "variation_2_group_costs",
  "variation_3_name",
  "variation_3_values",
  "variation_3_is_color",
  "variation_3_shades",
  "variation_3_value_prices",
  "variation_3_value_costs",
  "variation_3_group_prices",
  "variation_3_group_costs",
  "combo_prices",
  "combo_costs",
  "price_vary_on",
  "group_prices",
  "group_costs",
  "color_prices",
  "color_costs",
  "cell_prices",
  "cell_costs",
  "disabled_combos",
  "cell_overrides",
];

export function emptyProfileRow(): ProfileRow {
  return Object.fromEntries(PROFILE_COLUMN_KEYS.map((k) => [k, ""])) as Record<ProfileColumnKey, string>;
}

export function isProfileRowEmpty(row: ProfileRow): boolean {
  return PROFILE_COLUMN_KEYS.every((k) => !row[k].trim());
}

function money(cents: number | null): string {
  return cents == null ? "" : (cents / 100).toFixed(2);
}

/** Fiyat listesi: "24.99, , 27.99" gibi bos girdilere izin verir (parseList bosluklari atardi). */
function splitAligned(value: string): string[] {
  const t = value.trim();
  if (!t) return [];
  return t.split(/[,;]/).map((s) => s.trim());
}

/** "a=1; b=2" biçimi (insan tarafindan duzenlenebilir). */
function kvJoin(entries: readonly (readonly [string, string])[]): string {
  return entries.map(([k, v]) => `${k}=${v}`).join("; ");
}

const pairKey = (size: string, color: string) => `${size}|${color}`;

/** "anahtar=deger; ..." ayristirir; bicim hatalari errors'a eklenir. */
function parseKv(raw: string, col: string, errors: string[]): { key: string; value: number }[] {
  const out: { key: string; value: number }[] = [];
  for (const part of raw.split(/[;\n]/)) {
    const t = part.trim();
    if (!t) continue;
    const i = t.lastIndexOf("=");
    if (i <= 0) {
      errors.push(`${col}: "${t}" için "ad=değer" biçimi gerekli`);
      continue;
    }
    const n = parseNumber(t.slice(i + 1).trim());
    if (n == null || n < 0) {
      errors.push(`${col}: geçerli bir tutar olmalı ("${t}")`);
      continue;
    }
    out.push({ key: t.slice(0, i).trim(), value: n });
  }
  return out;
}

/** "beden|renk; ..." ayristirir. */
function parsePairs(raw: string, col: string, errors: string[]): { size: string; color: string }[] {
  const out: { size: string; color: string }[] = [];
  for (const part of raw.split(/[;\n]/)) {
    const t = part.trim();
    if (!t) continue;
    const pair = splitPair(t);
    if (!pair) errors.push(`${col}: "${t}" için "beden|renk" biçimi gerekli`);
    else out.push(pair);
  }
  return out;
}

function splitPair(key: string): { size: string; color: string } | null {
  const i = key.indexOf("|");
  if (i <= 0 || i === key.length - 1) return null;
  return { size: key.slice(0, i).trim(), color: key.slice(i + 1).trim() };
}

// --- ESKI grup fiyat sutunlari (yalnizca ice aktarma; fiyatlar degerlere indirilir) ------------------

type GroupAmounts = Map<string, { price: number | null; cost: number | null }>;

/** group_prices / group_costs sutunlarini (grup=tutar; ...) okur; grup adi degerlerde yoksa hata. */
function parseGroupAmounts(values: readonly string[], cols: { price: ProfileColumnKey; cost: ProfileColumnKey }, row: ProfileRow, errors: string[]): GroupAmounts {
  const known = new Set(values.map((v) => legacyGroupOf(v)));
  const out: GroupAmounts = new Map();
  for (const [col, field] of [[cols.price, "price"], [cols.cost, "cost"]] as const) {
    for (const { key, value } of parseKv(row[col], col, errors)) {
      if (!known.has(key)) {
        errors.push(`${col}: "${key}" değerlerde yok (eski grup = değerde " / " öncesi)`);
        continue;
      }
      const g = out.get(key) ?? { price: null, cost: null };
      g[field] = value;
      out.set(key, g);
    }
  }
  return out;
}

/** Grup tutarlarini, kendi fiyati/maliyeti bos olan degerlere yazar (etkin fiyatlar eski dosyadakiyle ayni kalir). */
function pushDownAmounts<T extends { value: string; price?: number | null; cost?: number | null }>(rows: T[], groups: GroupAmounts): T[] {
  if (groups.size === 0) return rows;
  return rows.map((r) => {
    const g = groups.get(legacyGroupOf(r.value) ?? "");
    if (!g) return r;
    return { ...r, price: (r.price ?? 0) > 0 ? r.price : g.price, cost: r.cost ?? g.cost };
  });
}

// --- Genel varyasyon sutunlari ---------------------------------------------------

const VAR_COUNT = 3;
type VarField = "name" | "values" | "is_color" | "shades" | "value_prices" | "value_costs" | "group_prices" | "group_costs";
const vk = (i: number, f: VarField) => `variation_${i}_${f}` as ProfileColumnKey;

/** Dosyadaki fiyat kipi (1 tabanli) <-> model (0 tabanli). */
export function priceModeToFile(mode: PriceMode | null): string {
  if (mode === null) return "auto";
  if (mode === "none" || mode === "all") return mode;
  return `variation:${Number(mode.slice("variation:".length)) + 1}`;
}

const aligned = (vals: readonly (number | null | undefined)[]) => (vals.some((v) => v != null) ? vals.map((v) => money(v ?? null)).join(", ") : "");

/** Modeli genel varyasyon sutunlarina yazar (yeni biçim). */
function fillVariationColumns(row: ProfileRow, model: VariationModel): void {
  model.variations.slice(0, VAR_COUNT).forEach((v, idx) => {
    const i = idx + 1;
    row[vk(i, "name")] = v.name;
    row[vk(i, "values")] = formatList(v.values.map((x) => x.value));
    row[vk(i, "is_color")] = formatBool(v.isColor);
    if (v.isColor) row[vk(i, "shades")] = v.values.map((x) => (x.shade === "dark" ? "dark" : "light")).join(", ");
    row[vk(i, "value_prices")] = aligned(v.values.map((x) => x.priceCents));
    row[vk(i, "value_costs")] = aligned(v.values.map((x) => x.costCents));
  });
  row.price_vary_on = priceModeToFile(model.variations.length === 0 ? "none" : model.priceMode);
  const key = (keys: readonly string[]) => keys.join("|");
  row.combo_prices = kvJoin(model.combos.filter((c) => c.priceCents != null).map((c) => [key(c.keys), money(c.priceCents)]));
  row.combo_costs = kvJoin(model.combos.filter((c) => c.costCents != null).map((c) => [key(c.keys), money(c.costCents)]));
  row.disabled_combos = model.combos.filter((c) => c.enabled === false).map((c) => key(c.keys)).join("; ");
}

type GenericInput = NonNullable<ProfileInput["variations"]>;

/** Yeni biçim: 1-3 genel varyasyonu ayristirir (hatalar errors'a). */
function parseGenericVariations(row: ProfileRow, errors: string[]): GenericInput {
  const vars: GenericInput["variations"] = [];
  const legacyGroups: GroupAmounts[] = [];
  const entries: { name: string; values: string[] }[] = [];
  let colorCount = 0;
  for (let i = 1; i <= VAR_COUNT; i++) {
    const name = row[vk(i, "name")].trim();
    const values = parseList(row[vk(i, "values")]);
    const any = row[vk(i, "name")].trim() || values.length > 0;
    if (!any) {
      for (const f of ["is_color", "shades", "value_prices", "value_costs", "group_prices", "group_costs"] as const) {
        if (row[vk(i, f)].trim() && !(f === "is_color" && parseBool(row[vk(i, f)]) !== true)) errors.push(`${vk(i, f)}: ${i}. varyasyonun adı ve değerleri boş`);
      }
      continue;
    }
    if (!name) errors.push(`${vk(i, "name")}: varyasyon adı gerekli`);
    if (values.length === 0) errors.push(`${vk(i, "values")}: varyasyon değerleri gerekli`);
    if (new Set(values).size !== values.length) errors.push(`${vk(i, "values")}: değerler benzersiz olmalı`);
    const colorFlag = parseBool(row[vk(i, "is_color")]);
    if (colorFlag === null) errors.push(`${vk(i, "is_color")}: TRUE veya FALSE olmalı`);
    const isColor = colorFlag === true;
    if (isColor) colorCount++;

    const shades = splitAligned(row[vk(i, "shades")]);
    if (shades.length > values.length) errors.push(`${vk(i, "shades")}: ton sayısı (${shades.length}) değer sayısından (${values.length}) fazla`);
    const prices = splitAligned(row[vk(i, "value_prices")]);
    const costs = splitAligned(row[vk(i, "value_costs")]);
    if (prices.length > values.length) errors.push(`${vk(i, "value_prices")}: fiyat sayısı (${prices.length}) değer sayısından (${values.length}) fazla`);
    if (costs.length > values.length) errors.push(`${vk(i, "value_costs")}: maliyet sayısı (${costs.length}) değer sayısından (${values.length}) fazla`);
    const cellNum = (cells: string[], j: number, col: ProfileColumnKey): number | null => {
      const raw = cells[j];
      if (!raw) return null;
      const n = parseNumber(raw);
      if (n == null) {
        errors.push(`${col}: geçerli bir sayı olmalı ("${raw}")`);
        return null;
      }
      return n;
    };
    const vals = values.map((value, j) => {
      const sh = (shades[j] ?? "").toLowerCase();
      if (sh && sh !== "light" && sh !== "dark") errors.push(`${vk(i, "shades")}: "${shades[j]}" geçersiz (light veya dark)`);
      return {
        value,
        ...(isColor ? { shade: sh === "dark" ? ("dark" as const) : ("light" as const) } : {}),
        price: cellNum(prices, j, vk(i, "value_prices")),
        cost: cellNum(costs, j, vk(i, "value_costs")),
      };
    });

    legacyGroups.push(parseGroupAmounts(values, { price: vk(i, "group_prices"), cost: vk(i, "group_costs") }, row, errors));
    vars.push({ name, isColor, values: vals });
    entries.push({ name, values });
  }
  if (colorCount > 1) errors.push("variation_*_is_color: en fazla bir varyasyon renk olabilir");
  // Bos birakilan bir varyasyondan sonra baskasi doluysa sira anlamsiz olur
  for (let i = 1; i < VAR_COUNT; i++) {
    const empty = !row[vk(i, "name")].trim() && parseList(row[vk(i, "values")]).length === 0;
    const laterFilled = Array.from({ length: VAR_COUNT - i }, (_, k) => i + 1 + k).some((j) => row[vk(j, "name")].trim() || parseList(row[vk(j, "values")]).length > 0);
    if (empty && laterFilled) {
      errors.push(`variation_${i}_name: ${i}. varyasyon boş ama sonrakiler dolu; varyasyonları sırayla doldurun`);
      break;
    }
  }

  // fiyat kipi (dosyada 1 tabanli)
  let priceMode: string | null = null;
  const vary = row.price_vary_on.trim().toLowerCase();
  if (vary && vary !== "auto" && vary !== "legacy") {
    if (vary === "none" || vary === "all") priceMode = vary;
    else {
      const m = /^variation:(\d+)$/.exec(vary);
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= vars.length) priceMode = `variation:${Number(m[1]) - 1}`;
      else errors.push(`price_vary_on: geçersiz değer ("${vary}"). Seçenekler: none, variation:1 … variation:${Math.max(vars.length, 1)}, all, auto`);
    }
  }

  // kombinasyonlar
  const combos = new Map<string, { keys: string[]; price: number | null; cost: number | null; enabled?: boolean }>();
  const touch = (raw: string, col: string) => {
    const keys = raw.split("|").map((k) => k.trim());
    if (keys.length !== vars.length || keys.some((k, i) => !entries[i].values.includes(k))) {
      errors.push(`${col}: "${raw}" varyasyon değerleriyle eşleşmiyor (${vars.length} değer, "|" ile, varyasyon sırasıyla)`);
      return null;
    }
    const id = keys.join("\u0001");
    let c = combos.get(id);
    if (!c) {
      c = { keys, price: null, cost: null };
      combos.set(id, c);
    }
    return c;
  };
  for (const [col, field] of [["combo_prices", "price"], ["combo_costs", "cost"], ["cell_prices", "price"], ["cell_costs", "cost"]] as const) {
    for (const { key, value } of parseKv(row[col], col, errors)) {
      const c = touch(key, col);
      if (c) c[field] = value;
    }
  }
  for (const part of row.disabled_combos.split(/[;\n]/)) {
    const t = part.trim();
    if (!t) continue;
    const c = touch(t, "disabled_combos");
    if (c) c.enabled = false;
  }
  // Eski grup tutarlari yalniz fiyat kipi onlari kullaniyorsa gecerliydi (hepsi veya o varyasyon)
  const variations = vars.map((v, i) => (priceMode === "all" || priceMode === `variation:${i}` ? { ...v, values: pushDownAmounts(v.values, legacyGroups[i]) } : v));
  return { variations, priceMode, combos: [...combos.values()] };
}

const OLD_FORMAT_KEYS: readonly ProfileColumnKey[] = ["sizes", "size_prices", "size_costs", "light_colors", "dark_colors", "cell_overrides", "color_prices", "color_costs"];

/** Satir yeni (genel) biçimde mi: varyasyon sütunları doluysa; hiç eski sütun dolu değilse ve dosyada variation_1_name sütunu varsa. */
export function isGenericRow(row: ProfileRow): boolean {
  const hasNew = [1, 2, 3].some((i) => row[vk(i, "name")].trim() || row[vk(i, "values")].trim());
  if (hasNew) return true;
  const hasOld = OLD_FORMAT_KEYS.some((k) => row[k].trim());
  return !hasOld && !(row.absent ?? []).includes("variation_1_name");
}

/** Eski biçimli (beden/renk) dosya, 3 varyasyonlu mevcut profili sessizce bozacaksa Türkçe hata; yoksa null. */
export function legacyImportConflict(row: ProfileRow, existing: ProfileDTO | undefined): string | null {
  if (!existing || isGenericRow(row)) return null;
  return existing.variationModel.variations.length > 2
    ? `"${existing.name}" profilinin ${existing.variationModel.variations.length} varyasyonu var; eski biçimli (size/color) dosya fazlasını silerdi. Profili yeniden dışa aktarıp yeni sütunlarla içe aktarın.`
    : null;
}

/** Önizleme özeti: "2 varyasyon (30 beden × 12 renk)". */
export function profileRowSummary(row: ProfileRow): string {
  const generic = [1, 2, 3].map((i) => ({ n: row[vk(i, "name")].trim(), c: parseList(row[vk(i, "values")]).length })).filter((v) => v.n || v.c > 0);
  const price = row.price ? `$${row.price}` : "—";
  if (generic.length > 0) return `${price} · ${generic.map((v) => `${v.c} ${v.n || "değer"}`).join(" × ")}`;
  const countList = (t: string) => parseList(t).length;
  return `${price} · ${countList(row.sizes)} beden · ${countList(row.light_colors) + countList(row.dark_colors)} renk`;
}

// --- DTO -> satir -----------------------------------------------------------

export function rowFromProfile(p: ProfileDTO): ProfileRow {
  const row = emptyProfileRow();
  row.name = p.name;
  row.description = p.description;
  row.price = money(p.price);
  row.quantity = String(p.quantity);
  fillVariationColumns(row, p.variationModel);
  row.taxonomy_id = p.taxonomyId == null ? "" : String(p.taxonomyId);
  row.shipping_profile_id = p.shippingProfileId ?? "";
  row.return_policy_id = p.returnPolicyId ?? "";
  row.readiness_state_id = p.readinessStateId ?? "";
  row.production_partner_ids = formatList(p.productionPartnerIds);
  row.materials = formatList(p.materials);
  row.who_made = p.whoMade;
  row.when_made = p.whenMade;
  row.is_digital = formatBool(p.isDigital);
  row.tags = formatList(p.tags);
  row.styles = formatList(p.styles);
  row.is_supply = formatBool(p.isSupply);
  row.item_weight = p.itemWeight == null ? "" : String(p.itemWeight);
  row.item_weight_unit = p.itemWeightUnit ?? "";
  row.item_length = p.itemLength == null ? "" : String(p.itemLength);
  row.item_width = p.itemWidth == null ? "" : String(p.itemWidth);
  row.item_height = p.itemHeight == null ? "" : String(p.itemHeight);
  row.item_dimensions_unit = p.itemDimensionsUnit ?? "";
  row.should_auto_renew = formatBool(p.shouldAutoRenew);
  row.is_taxable = formatBool(p.isTaxable);
  row.personalization_enabled = formatBool(p.personalization.enabled);
  row.personalization_required = formatBool(p.personalization.required);
  row.personalization_instructions = p.personalization.instructions;
  row.personalization_char_limit = String(p.personalization.charLimit);
  row.personalization_questions = p.personalization.questions.length > 0 ? JSON.stringify(p.personalization.questions) : "";
  row.attributes = p.attributes.length > 0 ? JSON.stringify(p.attributes) : "";
  row.base_cost = money(p.baseCostCents);
  row.buyer_shipping = money(p.buyerShippingCents);
  row.notes = p.notes ?? "";
  row.catalog_style = p.catalogStyle ?? "";
  return row;
}

// --- satir -> girdi -----------------------------------------------------------

export type ParsedProfileRow = { ok: true; input: ProfileInput } | { ok: false; errors: string[] };

/** Satiri ayristirir ve dogrular. Hatalar Turkce ve sutun adini icerir. */
export function parseProfileRow(row: ProfileRow): ParsedProfileRow {
  const errors: string[] = [];

  const num = (key: ProfileColumnKey): number | null | undefined => {
    const raw = row[key].trim();
    if (!raw) return undefined;
    const n = parseNumber(raw);
    if (n == null) {
      errors.push(`${key}: geçerli bir sayı olmalı ("${raw}")`);
      return undefined;
    }
    return n;
  };

  const weight = num("item_weight");
  const length = num("item_length");
  const width = num("item_width");
  const height = num("item_height");
  const charLimit = num("personalization_char_limit");
  const price = num("price");
  const quantity = num("quantity");
  const taxonomy = num("taxonomy_id");
  const baseCost = num("base_cost");
  const buyerShipping = num("buyer_shipping");

  const generic = isGenericRow(row);
  if (generic && OLD_FORMAT_KEYS.some((k) => row[k].trim()) && [1, 2, 3].some((i) => row[vk(i, "name")].trim() || row[vk(i, "values")].trim())) {
    errors.push("Hem eski (sizes, light_colors, ... ) hem yeni (variation_N_*) varyasyon sütunları dolu; birini boşaltın");
  }
  const genericVariations = generic ? parseGenericVariations(row, errors) : undefined;

  const sizeValues = generic ? [] : parseList(row.sizes);
  const priceCells = splitAligned(row.size_prices);
  const costCells = splitAligned(row.size_costs);
  if (priceCells.length > sizeValues.length) {
    errors.push(`size_prices: fiyat sayısı (${priceCells.length}) beden sayısından (${sizeValues.length}) fazla`);
  }
  if (costCells.length > sizeValues.length) {
    errors.push(`size_costs: maliyet sayısı (${costCells.length}) beden sayısından (${sizeValues.length}) fazla`);
  }
  const cell = (cells: string[], i: number, key: string): number | null => {
    const raw = cells[i];
    if (!raw) return null;
    const n = parseNumber(raw);
    if (n == null) {
      errors.push(`${key}: geçerli bir sayı olmalı ("${raw}")`);
      return null;
    }
    return n;
  };
  const sizes = sizeValues.map((value, i) => ({
    value,
    price: cell(priceCells, i, "size_prices"),
    cost: cell(costCells, i, "size_costs"),
  }));

  const colors: ColorOption[] = generic
    ? []
    : [
        ...parseList(row.light_colors).map((value) => ({ value, shade: "light" as const })),
        ...parseList(row.dark_colors).map((value) => ({ value, shade: "dark" as const })),
      ];

  const who = row.who_made.trim().toLowerCase();
  if (who && !(WHO_MADE as readonly string[]).includes(who)) {
    errors.push(`who_made: geçersiz değer. Seçenekler: ${WHO_MADE.join(", ")}`);
  }
  const when = row.when_made.trim().toLowerCase();
  if (when && !(WHEN_MADE as readonly string[]).includes(when)) {
    errors.push(`when_made: geçersiz değer ("${when}")`);
  }
  const digital = parseBool(row.is_digital);
  if (digital === null) errors.push("is_digital: TRUE veya FALSE olmalı");
  if (taxonomy != null && (!Number.isInteger(taxonomy) || taxonomy <= 0)) {
    errors.push("taxonomy_id: pozitif tam sayı olmalı");
  }
  if (quantity != null && !Number.isInteger(quantity)) errors.push("quantity: tam sayı olmalı");

  const weightUnit = row.item_weight_unit.trim().toLowerCase();
  if (weightUnit && !(WEIGHT_UNITS as readonly string[]).includes(weightUnit)) {
    errors.push(`item_weight_unit: geçersiz değer. Seçenekler: ${WEIGHT_UNITS.join(", ")}`);
  }
  const dimUnit = row.item_dimensions_unit.trim().toLowerCase();
  if (dimUnit && !(DIMENSION_UNITS as readonly string[]).includes(dimUnit)) {
    errors.push(`item_dimensions_unit: geçersiz değer. Seçenekler: ${DIMENSION_UNITS.join(", ")}`);
  }
  const bool = (key: ProfileColumnKey, fallback: boolean): boolean => {
    const v = parseBool(row[key]);
    if (v === null) {
      errors.push(`${key}: TRUE veya FALSE olmalı`);
      return fallback;
    }
    return v ?? fallback;
  };
  const isSupply = bool("is_supply", false);
  const autoRenew = bool("should_auto_renew", true);
  const taxable = bool("is_taxable", true);
  const persEnabled = bool("personalization_enabled", false);
  const persRequired = bool("personalization_required", false);

  const json = (key: ProfileColumnKey): unknown[] => {
    const raw = row[key].trim();
    if (!raw) return [];
    try {
      const v: unknown = JSON.parse(raw);
      if (Array.isArray(v)) return v;
    } catch {
      /* asagida hata eklenir */
    }
    errors.push(`${key}: geçerli bir JSON dizisi olmalı`);
    return [];
  };
  const questions = json("personalization_questions").flatMap((q, i) => {
    const parsedQ = personalizationQuestionSchema.safeParse(q);
    if (!parsedQ.success) {
      errors.push(`personalization_questions[${i + 1}]: ${parsedQ.error.issues[0]?.message ?? "geçersiz soru"}`);
      return [];
    }
    return [parsedQ.data];
  });
  const attributes = json("attributes");
  const cells: { size: string; color: string; price: number | null; cost: number | null; enabled?: boolean }[] = [];
  (generic ? [] : json("cell_overrides")).forEach((c, i) => {
    const o = c && typeof c === "object" ? (c as Record<string, unknown>) : null;
    if (!o || typeof o.size !== "string" || typeof o.color !== "string") {
      errors.push(`cell_overrides[${i + 1}]: size ve color gerekli`);
      return;
    }
    cells.push({
      size: o.size,
      color: o.color,
      price: typeof o.price === "number" ? o.price : null,
      cost: typeof o.cost === "number" ? o.cost : null,
    });
  });

  // --- fiyat kipi, grup/renk/hucre fiyatlari (yeni sutunlar) ---
  let priceVaryOn: ProfileInput["priceVaryOn"];
  const varyRaw = generic ? "" : row.price_vary_on.trim().toLowerCase();
  if (varyRaw === "auto" || varyRaw === "legacy") priceVaryOn = null;
  else if (varyRaw) {
    if ((PRICE_VARY_ON as readonly string[]).includes(varyRaw)) priceVaryOn = varyRaw as ProfileInput["priceVaryOn"];
    else errors.push(`price_vary_on: geçersiz değer. Seçenekler: ${PRICE_VARY_ON.join(", ")}, auto`);
  }

  // Eski group_prices/group_costs: yalniz kip size/both ise gecerliydi; bedenlerin bos fiyat/maliyetine indirilir
  const sizeGroups = generic ? new Map() : parseGroupAmounts(sizeValues, { price: "group_prices", cost: "group_costs" }, row, errors);
  const sizesWithGroups = priceVaryOn === "size" || priceVaryOn === "both" ? pushDownAmounts(sizes, sizeGroups) : sizes;
  const sizeNames = new Set(sizeValues);
  const colorNames = new Set(colors.map((c) => c.value));
  const colorsWithPrices: (ColorOption & { price?: number; cost?: number })[] = colors.map((c) => ({ ...c }));
  for (const [col, field] of generic ? [] : ([["color_prices", "price"], ["color_costs", "cost"]] as const)) {
    for (const { key, value } of parseKv(row[col], col, errors)) {
      const target = colorsWithPrices.find((c) => c.value === key);
      if (!target) {
        errors.push(`${col}: "${key}" renkler arasında yok`);
        continue;
      }
      target[field] = value;
    }
  }

  const cellMap = new Map(cells.map((c) => [pairKey(c.size, c.color), c]));
  const touchCell = (size: string, color: string, col: string) => {
    if (!sizeNames.has(size) || !colorNames.has(color)) {
      errors.push(`${col}: "${size}|${color}" beden/renk listesinde yok`);
      return null;
    }
    const k = pairKey(size, color);
    let c = cellMap.get(k);
    if (!c) {
      c = { size, color, price: null, cost: null };
      cellMap.set(k, c);
      cells.push(c);
    }
    return c;
  };
  for (const [col, field] of generic ? [] : ([["cell_prices", "price"], ["cell_costs", "cost"]] as const)) {
    for (const { key, value } of parseKv(row[col], col, errors)) {
      const pair = splitPair(key);
      if (!pair) {
        errors.push(`${col}: "${key}" için "beden|renk=değer" biçimi gerekli`);
        continue;
      }
      const c = touchCell(pair.size, pair.color, col);
      if (c) c[field] = value;
    }
  }
  for (const pair of generic ? [] : parsePairs(row.disabled_combos, "disabled_combos", errors)) {
    const c = touchCell(pair.size, pair.color, "disabled_combos");
    if (c) c.enabled = false;
  }

  if (errors.length > 0) return { ok: false, errors };

  const input: ProfileInput = {
    name: row.name,
    description: row.description,
    price: price as number, // undefined ise zod "Baz fiyat gerekli" der
    quantity: quantity ?? undefined,
    sizeName: row.size_name.trim() || undefined,
    sizes: sizesWithGroups,
    colorName: row.color_name.trim() || undefined,
    colors: colorsWithPrices,
    taxonomyId: taxonomy ?? null,
    shippingProfileId: row.shipping_profile_id.trim() || null,
    returnPolicyId: row.return_policy_id.trim() || null,
    readinessStateId: row.readiness_state_id.trim() || null,
    productionPartnerIds: parseList(row.production_partner_ids),
    materials: parseList(row.materials).map((m) => m.toLowerCase()),
    whoMade: (who || undefined) as ProfileInput["whoMade"],
    whenMade: (when || undefined) as ProfileInput["whenMade"],
    isDigital: digital === true,
    isSupply,
    tags: parseList(row.tags).map((t) => t.toLowerCase()),
    styles: parseList(row.styles),
    itemWeight: weight ?? null,
    itemLength: length ?? null,
    itemWidth: width ?? null,
    itemHeight: height ?? null,
    itemWeightUnit: (weightUnit || null) as ProfileInput["itemWeightUnit"],
    itemDimensionsUnit: (dimUnit || null) as ProfileInput["itemDimensionsUnit"],
    shouldAutoRenew: autoRenew,
    isTaxable: taxable,
    attributes: attributes as ProfileInput["attributes"],
    personalization: {
      enabled: persEnabled,
      required: persRequired,
      instructions: row.personalization_instructions.trim(),
      charLimit: charLimit ?? 256,
      questions,
    },
    cells,
    ...(genericVariations ? { variations: genericVariations } : {}),
    ...(priceVaryOn !== undefined ? { priceVaryOn } : {}),
    baseCost: baseCost ?? null,
    buyerShipping: buyerShipping ?? null,
    notes: row.notes.trim() || null,
    // Sutun yoksa (eski dosya) undefined: mevcut deger korunur; bos hucre = temizle
    ...((row.absent ?? []).includes("catalog_style") ? {} : { catalogStyle: row.catalog_style.trim() || null }),
  };

  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => {
        const where = i.path.length ? `${String(i.path[0])}: ` : "";
        return `${where}${i.message}`;
      }),
    };
  }
  return { ok: true, input };
}

/**
 * Dosyada hic bulunmayan eski sutunlar icin mevcut profilin degerlerini korur (renk fiyatlari, hucre ayarlari).
 * Fiyat kipi zaten "undefined = korunur" olarak ayristirilir.
 */
export function preserveAbsentColumns(
  input: ProfileInput,
  existing: ProfileDTO | undefined,
  absent: readonly ProfileColumnKey[] | undefined,
): ProfileInput {
  if (!existing || !absent || absent.length === 0 || input.variations) return input;
  const gone = new Set<string>(absent);
  const out: ProfileInput = { ...input };
  if (gone.has("color_prices") || gone.has("color_costs")) {
    out.colors = (input.colors ?? []).map((c) => {
      const old = existing.colors.find((e) => e.value === c.value);
      if (!old) return c;
      return {
        ...c,
        ...(gone.has("color_prices") && old.priceCents != null ? { price: old.priceCents / 100 } : {}),
        ...(gone.has("color_costs") && old.costCents != null ? { cost: old.costCents / 100 } : {}),
      };
    });
  }
  if (["cell_prices", "cell_costs", "disabled_combos", "cell_overrides"].every((k) => gone.has(k))) {
    out.cells = existing.cellOverrides.map((c) => ({
      size: c.size,
      color: c.color,
      price: c.priceCents == null ? null : c.priceCents / 100,
      cost: c.costCents == null ? null : c.costCents / 100,
      ...(c.enabled === false ? { enabled: false } : {}),
    }));
  }
  return out;
}
