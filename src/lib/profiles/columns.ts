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
import { PRICE_VARY_ON } from "@/lib/listing-types";
import { listSizeGroups, profileInputSchema, type ColorOption, type ProfileDTO, type ProfileInput } from "./types";

export type ProfileColumn = {
  key: string;
  required: boolean;
  width: number;
  numeric?: boolean;
  /** Rehber sayfasi: Turkce aciklama */
  description: string;
  example: string;
};

export const PROFILE_COLUMNS = [
  { key: "name", required: true, width: 28, description: "Profilin benzersiz adı. Aynı adla bir profil varsa güncellenir, yoksa yenisi oluşturulur.", example: "Comfort Colors Tişört" },
  { key: "description", required: true, width: 50, description: "Ürün açıklaması (İngilizce). Şablon kodları kullanılabilir ({sku}, {title}, {section}, {designs}, {colors}, {sizes}, {price}, {min_price}); Etsy'ye gönderilirken ilanın verisiyle değişir. En fazla 13000 karakter.", example: "Soft garment-dyed tee featuring the {sku} design." },
  { key: "price", required: true, width: 10, numeric: true, description: "Baz satış fiyatı (dolar, 0.20 - 50,000). Bedenin kendi fiyatı yoksa bu kullanılır.", example: "24.99" },
  { key: "quantity", required: false, width: 10, numeric: true, description: "Stok adedi (1-999). Boşsa 999.", example: "999" },
  { key: "size_name", required: false, width: 14, description: "Beden varyasyonunun adı. Boşsa Size.", example: "Size" },
  { key: "sizes", required: false, width: 30, description: "Virgülle ayrılmış beden listesi, sırayla (en fazla 30; her biri en fazla 20 karakter, parantez yok).", example: "S, M, L, XL, 2XL" },
  { key: "size_prices", required: false, width: 30, description: "Bedenlere sırayla karşılık gelen fiyatlar (dolar). Boş bırakılan beden baz fiyatı kullanır. Ondalık için nokta kullanın.", example: "24.99, 24.99, 24.99, 24.99, 27.99" },
  { key: "size_costs", required: false, width: 30, description: "Bedenlere sırayla karşılık gelen üretim maliyetleri (dolar). Boş bırakılan beden base_cost kullanır.", example: "11.50, 11.50, 11.50, 11.50, 13.00" },
  { key: "color_name", required: false, width: 14, description: "Renk varyasyonunun adı. Boşsa Color.", example: "Color" },
  { key: "light_colors", required: false, width: 40, description: "Virgülle ayrılmış AÇIK renkli kıyafetler (her biri en fazla 20 karakter, parantez yok). Koyu mürekkepli tasarımlar yalnızca bunlara basılır.", example: "White, Ivory, Butter" },
  { key: "dark_colors", required: false, width: 40, description: "Virgülle ayrılmış KOYU renkli kıyafetler (her biri en fazla 20 karakter, parantez yok). Açık mürekkepli tasarımlar yalnızca bunlara basılır.", example: "Black, Navy, Forest Green" },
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
  { key: "cell_overrides", required: false, width: 40, description: 'ESKİ biçim (isteğe bağlı): hücre fiyat/maliyet JSON dizisi (dolar): [{"size":"2XL","color":"Black","price":29.99,"cost":13.5}]. Yeni dosyalarda cell_prices, cell_costs ve disabled_combos kullanın; dışa aktarma bu sütunu boş yazar.', example: "[]" },
  { key: "price_vary_on", required: false, width: 14, description: "Fiyat neye göre değişir: none (hepsi baz fiyat), size (bedene/gruba göre), color (renge göre), both (beden + renk + hücre). auto = mevcut fiyatlardan çıkar (eski davranış). Boşsa mevcut ayar korunur.", example: "both" },
  { key: "group_prices", required: false, width: 36, description: "Beden grubu fiyatları (dolar): grup=fiyat, noktalı virgülle ayrılır. Grup, beden adındaki \" / \" öncesidir (\"Short Sleeve / S\" -> Short Sleeve). Sütun varsa ve boşsa grup fiyatları temizlenir; sütun hiç yoksa korunur.", example: "Short Sleeve=24.99; Long Sleeve=29.99" },
  { key: "group_costs", required: false, width: 36, description: "Beden grubu üretim maliyetleri (dolar): grup=maliyet; noktalı virgülle ayrılır.", example: "Short Sleeve=11.50; Long Sleeve=14.00" },
  { key: "color_prices", required: false, width: 36, description: "Renge göre satış fiyatları (dolar): renk=fiyat; noktalı virgülle ayrılır. Sütun yoksa mevcut renk fiyatları korunur.", example: "Black=26.99; White=24.99" },
  { key: "color_costs", required: false, width: 36, description: "Renge göre üretim maliyetleri (dolar): renk=maliyet; noktalı virgülle ayrılır.", example: "Black=12.50" },
  { key: "cell_prices", required: false, width: 44, description: "Beden x renk hücre fiyatları (dolar): beden|renk=fiyat; noktalı virgülle ayrılır. Hücre fiyatı yalnızca price_vary_on = both iken (ya da eski davranışta) kullanılır.", example: "Short Sleeve / M|Black=26.99; Youth / S|White=19.99" },
  { key: "cell_costs", required: false, width: 44, description: "Beden x renk hücre maliyetleri (dolar): beden|renk=maliyet; noktalı virgülle ayrılır.", example: "Short Sleeve / M|Black=12.00" },
  { key: "disabled_combos", required: false, width: 44, description: "Sunulmayan (kapalı) beden x renk kombinasyonları: beden|renk; noktalı virgülle ayrılır. cell_prices/cell_costs/disabled_combos/cell_overrides sütunlarının hiçbiri yoksa mevcut hücre ayarları korunur.", example: "Youth / XS|Black; Youth / XS|Navy" },
  { key: "base_cost", required: false, width: 12, numeric: true, description: "Baz üretim maliyeti (dolar). Kâr hesabında, kendi maliyeti olmayan bedenler için kullanılır.", example: "11.50" },
  { key: "buyer_shipping", required: false, width: 14, numeric: true, description: "Alıcının ödediği kargo ücreti (dolar). Yalnızca Etsy ücret/kâr hesabında kullanılır.", example: "0" },
  { key: "notes", required: false, width: 30, description: "Kendi notlarınız (Etsy'ye gönderilmez).", example: "Sadece yaz sezonu" },
] as const satisfies readonly ProfileColumn[];

export type ProfileColumnKey = (typeof PROFILE_COLUMNS)[number]["key"];
export const PROFILE_COLUMN_KEYS = PROFILE_COLUMNS.map((c) => c.key) as ProfileColumnKey[];
export const PROFILE_REQUIRED_KEYS = PROFILE_COLUMNS.filter((c) => c.required).map((c) => c.key) as ProfileColumnKey[];
/** `absent`: dosyada hic bulunmayan (eski dosya) opsiyonel sutunlar; bunlar "degismesin" demektir. */
export type ProfileRow = Record<ProfileColumnKey, string> & { absent?: readonly ProfileColumnKey[] };

/** Eski dosyalarda olmayabilen sutunlar: yoklugu mevcut profil degerinin korunmasi demektir. */
export const LEGACY_OPTIONAL_KEYS: readonly ProfileColumnKey[] = [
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

// --- DTO -> satir -----------------------------------------------------------

export function rowFromProfile(p: ProfileDTO): ProfileRow {
  const row = emptyProfileRow();
  row.name = p.name;
  row.description = p.description;
  row.price = money(p.price);
  row.quantity = String(p.quantity);
  row.size_name = p.sizeName;
  row.sizes = formatList(p.sizes.map((s) => s.value));
  if (p.sizes.some((s) => s.priceCents != null)) row.size_prices = p.sizes.map((s) => money(s.priceCents)).join(", ");
  if (p.sizes.some((s) => s.costCents != null)) row.size_costs = p.sizes.map((s) => money(s.costCents)).join(", ");
  row.color_name = p.colorName;
  row.light_colors = formatList(p.colors.filter((c) => c.shade === "light").map((c) => c.value));
  row.dark_colors = formatList(p.colors.filter((c) => c.shade === "dark").map((c) => c.value));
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
  row.price_vary_on = p.priceVaryOn ?? "auto";
  row.group_prices = kvJoin(p.sizeGroupPrices.filter((g) => g.priceCents != null).map((g) => [g.group, money(g.priceCents)]));
  row.group_costs = kvJoin(p.sizeGroupPrices.filter((g) => g.costCents != null).map((g) => [g.group, money(g.costCents)]));
  row.color_prices = kvJoin(p.colors.filter((c) => c.priceCents != null).map((c) => [c.value, money(c.priceCents ?? null)]));
  row.color_costs = kvJoin(p.colors.filter((c) => c.costCents != null).map((c) => [c.value, money(c.costCents ?? null)]));
  row.cell_prices = kvJoin(p.cellOverrides.filter((c) => c.priceCents != null).map((c) => [pairKey(c.size, c.color), money(c.priceCents)]));
  row.cell_costs = kvJoin(p.cellOverrides.filter((c) => c.costCents != null).map((c) => [pairKey(c.size, c.color), money(c.costCents)]));
  row.disabled_combos = p.cellOverrides
    .filter((c) => c.enabled === false)
    .map((c) => pairKey(c.size, c.color))
    .join("; ");
  row.base_cost = money(p.baseCostCents);
  row.buyer_shipping = money(p.buyerShippingCents);
  row.notes = p.notes ?? "";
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

  const sizeValues = parseList(row.sizes);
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

  const colors: ColorOption[] = [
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
  json("cell_overrides").forEach((c, i) => {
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
  const varyRaw = row.price_vary_on.trim().toLowerCase();
  if (varyRaw === "auto" || varyRaw === "legacy") priceVaryOn = null;
  else if (varyRaw) {
    if ((PRICE_VARY_ON as readonly string[]).includes(varyRaw)) priceVaryOn = varyRaw as ProfileInput["priceVaryOn"];
    else errors.push(`price_vary_on: geçersiz değer. Seçenekler: ${PRICE_VARY_ON.join(", ")}, auto`);
  }

  const absent = new Set<string>(row.absent ?? []);
  const sizeNames = new Set(sizeValues);
  const colorNames = new Set(colors.map((c) => c.value));
  const groupNames = new Set(listSizeGroups(sizeValues.map((value) => ({ value }))));

  let sizeGroups: { group: string; price: number | null; cost: number | null }[] | undefined;
  if (!absent.has("group_prices") || !absent.has("group_costs")) {
    const map = new Map<string, { group: string; price: number | null; cost: number | null }>();
    for (const [col, field] of [["group_prices", "price"], ["group_costs", "cost"]] as const) {
      for (const { key, value } of parseKv(row[col], col, errors)) {
        if (!groupNames.has(key)) {
          errors.push(`${col}: "${key}" beden gruplarında yok (grup = beden adında " / " öncesi)`);
          continue;
        }
        const g = map.get(key) ?? { group: key, price: null, cost: null };
        g[field] = value;
        map.set(key, g);
      }
    }
    sizeGroups = [...map.values()];
  }

  const colorsWithPrices: (ColorOption & { price?: number; cost?: number })[] = colors.map((c) => ({ ...c }));
  for (const [col, field] of [["color_prices", "price"], ["color_costs", "cost"]] as const) {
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
  for (const [col, field] of [["cell_prices", "price"], ["cell_costs", "cost"]] as const) {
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
  for (const pair of parsePairs(row.disabled_combos, "disabled_combos", errors)) {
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
    sizes,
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
    ...(priceVaryOn !== undefined ? { priceVaryOn } : {}),
    ...(sizeGroups !== undefined ? { sizeGroups } : {}),
    baseCost: baseCost ?? null,
    buyerShipping: buyerShipping ?? null,
    notes: row.notes.trim() || null,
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
 * Fiyat kipi ve grup fiyatlari zaten "undefined = korunur" olarak ayristirilir.
 */
export function preserveAbsentColumns(
  input: ProfileInput,
  existing: ProfileDTO | undefined,
  absent: readonly ProfileColumnKey[] | undefined,
): ProfileInput {
  if (!existing || !absent || absent.length === 0) return input;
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
