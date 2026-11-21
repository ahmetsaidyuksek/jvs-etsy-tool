// Toplu duzenleme / iceri aktarma icin tek kaynak sutun tanimi ve donusumler.
// Client ve server tarafinda kullanilir; "server-only" icermez.
//
// Bir satir = bir ilan. Satir degerleri HER ZAMAN string'dir (hucre metni). Donusumler:
//   rowFromListing(dto)      ListingDTO (sent)  -> BulkRow (dolar metni)
//   rowToListingInput(row)   BulkRow            -> ListingInput (dolar)
import { LISTING_STATE_LABELS, WHO_MADE_LABELS, whenMadeLabel } from "@/lib/etsy/options";
import {
  MAX_PRODUCTS,
  MAX_PRODUCTS_THREE_VARIATIONS,
  validateMaterials,
  validatePriceUsd,
  validateQuantity,
  validateSku,
  validateTags,
  validateTitle,
  validateVariationOptions,
  validateVariationValue,
  VARIATION_OPTIONS_MAX,
} from "@/lib/etsy/limits";
import {
  LISTING_STATES,
  WHEN_MADE,
  WHO_MADE,
  fromCents,
  isListingImageThumbUrl,
  type ListingDTO,
  type ListingInput,
} from "@/lib/listing-types";

export type ColumnType = "text" | "longtext" | "number" | "bool" | "enum" | "list" | "url";

export type ColumnSpec = {
  key: string;
  label: string;
  required: boolean;
  /** Piksel cinsinden varsayilan genislik */
  width: number;
  type: ColumnType;
  options?: { value: string; label: string }[];
  /** Varsayilan olarak gizli (Sutunlar menusunden acilir) */
  hiddenByDefault?: boolean;
  /** Sabit (sola yapisik) sutun */
  frozen?: boolean;
};

const IMAGE_KEY_LIST = [
  "image_1",
  "image_2",
  "image_3",
  "image_4",
  "image_5",
  "image_6",
  "image_7",
  "image_8",
  "image_9",
  "image_10",
  "image_11",
  "image_12",
  "image_13",
  "image_14",
  "image_15",
  "image_16",
  "image_17",
  "image_18",
  "image_19",
  "image_20",
] as const;
const IMAGE_COUNT = IMAGE_KEY_LIST.length;

const imageColumns = IMAGE_KEY_LIST.map((key, i) => ({
  key,
  label: `Görsel ${i + 1}`,
  required: false,
  width: 220,
  type: "url" as const,
  hiddenByDefault: i >= 3,
}));

export const COLUMNS = [
  { key: "sku", label: "SKU", required: true, width: 130, type: "text", frozen: true },
  { key: "title", label: "Başlık", required: true, width: 300, type: "text", frozen: true },
  { key: "description", label: "Açıklama", required: true, width: 260, type: "longtext" },
  { key: "price", label: "Fiyat ($)", required: true, width: 90, type: "number" },
  { key: "quantity", label: "Adet", required: false, width: 70, type: "number" },
  { key: "tags", label: "Etiketler", required: false, width: 260, type: "list" },
  { key: "materials", label: "Malzemeler", required: false, width: 160, type: "list", hiddenByDefault: true },
  { key: "taxonomy_id", label: "Kategori", required: false, width: 220, type: "number" },
  {
    key: "who_made",
    label: "Kim yaptı",
    required: false,
    width: 130,
    type: "enum",
    options: WHO_MADE.map((v) => ({ value: v, label: WHO_MADE_LABELS[v] })),
  },
  {
    key: "when_made",
    label: "Ne zaman yapıldı",
    required: false,
    width: 140,
    type: "enum",
    options: WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabel(v) })),
  },
  {
    key: "is_digital",
    label: "Dijital",
    required: false,
    width: 80,
    type: "bool",
    options: [
      { value: "FALSE", label: "Hayır" },
      { value: "TRUE", label: "Evet" },
    ],
  },
  {
    key: "state",
    label: "Durum",
    required: false,
    width: 100,
    type: "enum",
    options: LISTING_STATES.map((v) => ({ value: v, label: LISTING_STATE_LABELS[v] })),
  },
  { key: "shipping_profile_id", label: "Kargo profili ID", required: false, width: 140, type: "text", hiddenByDefault: true },
  { key: "return_policy_id", label: "İade politikası ID", required: false, width: 140, type: "text", hiddenByDefault: true },
  { key: "production_partner_ids", label: "Üretim ortağı ID", required: false, width: 150, type: "list", hiddenByDefault: true },
  { key: "variation_1_name", label: "Varyasyon 1 adı", required: false, width: 130, type: "text" },
  { key: "variation_1_values", label: "Varyasyon 1 değerleri", required: false, width: 200, type: "list" },
  { key: "variation_1_prices", label: "Varyasyon 1 fiyatları", required: false, width: 200, type: "list" },
  { key: "variation_2_name", label: "Varyasyon 2 adı", required: false, width: 130, type: "text" },
  { key: "variation_2_values", label: "Varyasyon 2 değerleri", required: false, width: 200, type: "list" },
  { key: "variation_3_name", label: "Varyasyon 3 adı", required: false, width: 130, type: "text" },
  { key: "variation_3_values", label: "Varyasyon 3 değerleri", required: false, width: 200, type: "list" },
  {
    key: "ads",
    label: "Ads",
    required: false,
    width: 70,
    type: "bool",
    hiddenByDefault: true,
    options: [
      { value: "FALSE", label: "Kapalı" },
      { value: "TRUE", label: "Açık" },
    ],
  },
  ...imageColumns,
] as const satisfies readonly ColumnSpec[];

export type ColumnKey = (typeof COLUMNS)[number]["key"];
export const COLUMN_KEYS = COLUMNS.map((c) => c.key) as ColumnKey[];
export const COLUMN_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c])) as unknown as Record<
  ColumnKey,
  ColumnSpec
>;
export const REQUIRED_KEYS = COLUMNS.filter((c) => c.required).map((c) => c.key) as ColumnKey[];
export const IMAGE_KEYS: readonly ColumnKey[] = IMAGE_KEY_LIST;

export type BulkRow = Record<ColumnKey, string>;
export type CellErrors = Partial<Record<ColumnKey, string>>;

export function emptyRow(): BulkRow {
  return Object.fromEntries(COLUMN_KEYS.map((k) => [k, ""])) as BulkRow;
}

// --- Hucre yardimcilari ------------------------------------------------------

/** Virgul veya noktalı virgülle ayrılmış liste -> bosluksuz, bos olmayan ogeler. */
export function parseList(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function formatList(items: readonly string[]): string {
  return items.join(", ");
}

/**
 * Fiyat listesi. ";" varsa ayirici ";" olur ve ondalik virgul desteklenir ("24,99; 27,99");
 * aksi halde virgul ayiricidir ("24.99, 27.99").
 */
export function parsePriceList(value: string | null | undefined): string[] {
  if (!value) return [];
  const sep = value.includes(";") ? /;/ : /,/;
  return value
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** "24,99", "$24.99", "1,234.50" -> sayi; gecersizse null. */
export function parseNumber(value: string | null | undefined): number | null {
  if (value == null) return null;
  let s = String(value).trim().replace(/[$\s]/g, "");
  if (!s) return null;
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    // Son gorunen isaret ondalik ayiricidir
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (hasComma) {
    // Tek virgul: 3 hane takip ediyorsa binlik ayirici, aksi halde ondalik
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const TRUE_WORDS = new Set(["true", "1", "yes", "y", "evet", "e", "x", "dogru", "doğru"]);
const FALSE_WORDS = new Set(["false", "0", "no", "n", "hayir", "hayır", "h", "yanlis", "yanlış"]);

/** Bos metin = bilinmiyor (undefined), taninmayan metin = null. */
export function parseBool(value: string | null | undefined): boolean | null | undefined {
  const s = (value ?? "").trim().toLowerCase();
  if (!s) return undefined;
  if (TRUE_WORDS.has(s)) return true;
  if (FALSE_WORDS.has(s)) return false;
  return null;
}

export function formatBool(value: boolean): string {
  return value ? "TRUE" : "FALSE";
}

/** Tum hucreleri string'e indirger (null/undefined -> ""). */
export function normalizeRow(raw: Partial<Record<string, unknown>>): BulkRow {
  const row = emptyRow();
  for (const key of COLUMN_KEYS) {
    const v = raw[key];
    row[key] = v == null ? "" : String(v);
  }
  return row;
}

export function parseCell(key: ColumnKey, value: string): string | number | boolean | string[] | null {
  const type = COLUMN_BY_KEY[key].type;
  if (type === "list") return key === "variation_1_prices" ? parsePriceList(value) : parseList(value);
  if (type === "number") return parseNumber(value);
  if (type === "bool") return parseBool(value) ?? false;
  const t = value.trim();
  return t === "" ? null : t;
}

export function formatCell(key: ColumnKey, value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return formatList(value.map(String));
  if (typeof value === "boolean") return formatBool(value);
  if (typeof value === "number") return key === "price" ? value.toFixed(2) : String(value);
  return String(value);
}

function formatMoney(cents: number): string {
  return fromCents(cents).toFixed(2);
}

function isBlank(s: string | undefined): boolean {
  return !s || !s.trim();
}

// --- DTO <-> satir -----------------------------------------------------------

/**
 * ListingDTO -> satir. Varyasyonlar propertyName'e gore gruplanir (en fazla 3; sira ilandaki sira). Deger fiyati yalnizca
 * 1. varyasyonda desteklenir: tek bir ozellik fiyatliysa ve ilk degilse o ozellik 1. sutuna alinir (eski davranis).
 * Kombinasyon fiyatlari (matris) ve fiyat kipi bu sayfada gosterilmez/yazilmaz; ilan sayfasinda duzenlenir.
 */
export function rowFromListing(dto: ListingDTO): BulkRow {
  const row = emptyRow();
  row.sku = dto.sku ?? "";
  row.title = dto.title;
  row.description = dto.description;
  row.price = formatMoney(dto.price);
  row.quantity = String(dto.quantity);
  row.tags = formatList(dto.tags);
  row.materials = formatList(dto.materials);
  row.taxonomy_id = dto.taxonomyId == null ? "" : String(dto.taxonomyId);
  row.who_made = dto.whoMade;
  row.when_made = dto.whenMade;
  row.is_digital = formatBool(dto.isDigital);
  row.state = dto.state;
  row.shipping_profile_id = dto.shippingProfileId ?? "";
  row.return_policy_id = dto.returnPolicyId ?? "";
  row.production_partner_ids = formatList(dto.productionPartnerIds);
  row.ads = formatBool(dto.adsEnabled);

  const groups = new Map<string, ListingDTO["variations"]>();
  for (const v of dto.variations) {
    const arr = groups.get(v.propertyName) ?? [];
    arr.push(v);
    groups.set(v.propertyName, arr);
  }
  let entries = [...groups.entries()];
  const priced = entries.filter(([, vs]) => vs.some((v) => v.price != null));
  if (entries.length > 1 && priced.length === 1 && entries[0] !== priced[0]) {
    entries = [priced[0], ...entries.filter((e) => e !== priced[0])];
  }
  const [first, second, third] = entries;
  if (first) {
    row.variation_1_name = first[0];
    row.variation_1_values = formatList(first[1].map((v) => v.value));
    if (first[1].some((v) => v.price != null)) {
      // Fiyati olmayan degerler ilan fiyatini kullanir
      row.variation_1_prices = formatList(first[1].map((v) => formatMoney(v.price ?? dto.price)));
    }
  }
  if (second) {
    row.variation_2_name = second[0];
    row.variation_2_values = formatList(second[1].map((v) => v.value));
  }
  if (third) {
    row.variation_3_name = third[0];
    row.variation_3_values = formatList(third[1].map((v) => v.value));
  }

  [...dto.images]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, IMAGE_COUNT)
    .forEach((img, i) => {
      row[IMAGE_KEYS[i]] = img.url;
    });
  return row;
}

/**
 * Satir -> ListingInput. Dogrulama yapmaz (bkz. validateRow); gecersiz sayilar icin NaN yerine
 * alanı atlar. Her cagri tam bir girdi uretir (guncellemede varyasyon/gorseller yeniden yazilir).
 */
/** 2. ve 3. varyasyon sutunlari (fiyatsiz). */
const EXTRA_VARIATION_KEYS = [
  ["variation_2_name", "variation_2_values"],
  ["variation_3_name", "variation_3_values"],
] as const;

export function rowToListingInput(row: BulkRow): ListingInput {
  const price = parseNumber(row.price);
  const quantity = parseNumber(row.quantity);
  const taxonomy = parseNumber(row.taxonomy_id);
  const isDigital = parseBool(row.is_digital);

  const variations: NonNullable<ListingInput["variations"]> = [];
  const name1 = row.variation_1_name.trim();
  const values1 = parseList(row.variation_1_values);
  const prices1 = parsePriceList(row.variation_1_prices);
  if (name1) {
    values1.forEach((value, i) => {
      const p = parseNumber(prices1[i]);
      variations.push({ propertyName: name1, value, price: p != null && p > 0 ? p : null });
    });
  }
  for (const [nameKey, valuesKey] of EXTRA_VARIATION_KEYS) {
    const name = row[nameKey].trim();
    if (!name) continue;
    for (const value of parseList(row[valuesKey])) variations.push({ propertyName: name, value });
  }

  const images = IMAGE_KEYS.map((k) => row[k].trim())
    .filter(Boolean)
    .map((url, i) => ({ url, rank: i + 1 }));

  const input: ListingInput = {
    title: row.title.trim(),
    description: row.description.trim(),
    price: price ?? 0,
    sku: row.sku.trim() || null,
    tags: parseList(row.tags).map((t) => t.toLowerCase()),
    materials: parseList(row.materials),
    taxonomyId: taxonomy != null && Number.isInteger(taxonomy) && taxonomy > 0 ? taxonomy : null,
    whoMade: (row.who_made.trim().toLowerCase() || "someone_else") as ListingInput["whoMade"],
    whenMade: (row.when_made.trim().toLowerCase() || "made_to_order") as ListingInput["whenMade"],
    isDigital: isDigital === true,
    state: (row.state.trim().toLowerCase() || "draft") as ListingInput["state"],
    shippingProfileId: row.shipping_profile_id.trim() || null,
    returnPolicyId: row.return_policy_id.trim() || null,
    productionPartnerIds: parseList(row.production_partner_ids),
    variations,
    images,
  };
  if (quantity != null && Number.isInteger(quantity)) input.quantity = quantity;
  return input;
}

// --- Dogrulama ---------------------------------------------------------------

export function normSku(sku: string): string {
  return sku.trim().toLowerCase();
}

/** SKU -> kac satirda gectigi (bos SKU sayilmaz). */
export function countSkus(rows: readonly BulkRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const k = normSku(r.sku);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

/**
 * Satiri dogrular; sutun anahtari -> Turkce hata mesaji. `allRows` yinelenen SKU kontrolu icindir
 * (buyuk listelerde tekrar tekrar sayim yapmamak icin `skuCounts` verilebilir).
 */
export function validateRow(
  row: BulkRow,
  allRows: readonly BulkRow[],
  skuCounts: Map<string, number> = countSkus(allRows),
): CellErrors {
  const e: CellErrors = {};

  const skuError = validateSku(row.sku);
  if (skuError) e.sku = skuError;
  else if ((skuCounts.get(normSku(row.sku)) ?? 0) > 1) e.sku = "Bu SKU birden fazla satırda var";

  const titleError = validateTitle(row.title);
  if (titleError) e.title = titleError;

  if (isBlank(row.description)) e.description = "Açıklama gerekli";
  else if (row.description.trim().length > 13000) e.description = "Açıklama çok uzun (en fazla 13000)";

  if (isBlank(row.price)) e.price = "Fiyat gerekli";
  else {
    const p = parseNumber(row.price);
    const priceError = validatePriceUsd(p, "Fiyat");
    if (priceError) e.price = priceError;
  }

  if (!isBlank(row.quantity)) {
    const q = parseNumber(row.quantity);
    const qtyError = validateQuantity(q);
    if (qtyError) e.quantity = qtyError;
  }

  const tagsError = validateTags(parseList(row.tags));
  if (tagsError) e.tags = tagsError;

  const materialsError = validateMaterials(parseList(row.materials));
  if (materialsError) e.materials = materialsError;

  if (!isBlank(row.taxonomy_id)) {
    const t = parseNumber(row.taxonomy_id);
    if (t == null || !Number.isInteger(t) || t <= 0) e.taxonomy_id = "Kategori ID pozitif tam sayı olmalı";
  }

  const checkEnum = (key: "who_made" | "when_made" | "state", allowed: readonly string[]) => {
    const v = row[key].trim().toLowerCase();
    if (v && !allowed.includes(v)) e[key] = `Geçersiz değer. Seçenekler: ${allowed.join(", ")}`;
  };
  checkEnum("who_made", WHO_MADE);
  checkEnum("when_made", WHEN_MADE);
  checkEnum("state", LISTING_STATES);

  if (!isBlank(row.is_digital) && parseBool(row.is_digital) === null) {
    e.is_digital = "TRUE veya FALSE olmalı";
  }

  if (!isBlank(row.ads) && parseBool(row.ads) === null) e.ads = "TRUE veya FALSE olmalı";

  const name1 = row.variation_1_name.trim();
  const values1 = parseList(row.variation_1_values);
  const prices1 = parsePriceList(row.variation_1_prices);
  if (name1) {
    const err = validateVariationValue(name1, "Varyasyon adı");
    if (err) e.variation_1_name = err;
  }
  if (name1 && values1.length === 0) e.variation_1_values = "Varyasyon değerleri gerekli";
  if (!name1 && values1.length > 0) e.variation_1_name = "Varyasyon adı gerekli";
  {
    const err = validateVariationOptions(values1);
    if (err) e.variation_1_values = err;
  }
  if (new Set(values1).size !== values1.length) e.variation_1_values = "Varyasyon değerleri benzersiz olmalı";
  if (prices1.length > 0) {
    if (prices1.length !== values1.length) {
      e.variation_1_prices = `Fiyat sayısı (${prices1.length}) değer sayısıyla (${values1.length}) aynı olmalı`;
    } else {
      for (const p of prices1) {
        const err = validatePriceUsd(parseNumber(p), "Varyasyon fiyatı");
        if (err) {
          e.variation_1_prices = err;
          break;
        }
      }
    }
  }

  // 2. ve 3. varyasyon (fiyatsiz)
  const counts: number[] = [values1.length];
  const usedNames: string[] = name1 ? [name1.toLowerCase()] : [];
  for (const [nameKey, valuesKey] of EXTRA_VARIATION_KEYS) {
    const name = row[nameKey].trim();
    const values = parseList(row[valuesKey]);
    if (name) {
      const err = validateVariationValue(name, "Varyasyon adı");
      if (err) e[nameKey] = err;
    }
    if (name && values.length === 0) e[valuesKey] = "Varyasyon değerleri gerekli";
    if (!name && values.length > 0) e[nameKey] = "Varyasyon adı gerekli";
    {
      const err = validateVariationOptions(values);
      if (err) e[valuesKey] = err;
    }
    if (new Set(values).size !== values.length) e[valuesKey] = "Varyasyon değerleri benzersiz olmalı";
    if (name) {
      if (usedNames.includes(name.toLowerCase())) e[nameKey] = "Varyasyon adları farklı olmalı";
      usedNames.push(name.toLowerCase());
    }
    if (name && values.length > 0) counts.push(values.length);
  }
  const used = counts.filter((c) => c > 0);
  const total = used.reduce((a, c) => a * c, 1);
  const cap = used.length >= 3 ? MAX_PRODUCTS_THREE_VARIATIONS : MAX_PRODUCTS;
  if (used.length > 0 && total > cap && !e.variation_1_values) {
    e.variation_1_values = `Toplam ürün sayısı en fazla ${cap} olabilir (şu an ${total}; her varyasyonda en fazla ${VARIATION_OPTIONS_MAX} seçenek${cap === MAX_PRODUCTS ? `; 3 varyasyonda ${MAX_PRODUCTS_THREE_VARIATIONS}` : ""})`;
  }

  for (const key of IMAGE_KEYS) {
    const v = row[key].trim();
    if (!v) continue;
    // Drive'a bagli gorsellerin dahili adresi de gecerlidir.
    let ok = isListingImageThumbUrl(v);
    if (!ok) {
      try {
        const u = new URL(v);
        ok = u.protocol === "http:" || u.protocol === "https:";
      } catch {
        ok = false;
      }
    }
    if (!ok) e[key] = "Görsel adresi http:// veya https:// ile başlamalı";
  }
  return e;
}

/** Tum satirlari dogrular (SKU sayimi bir kez yapilir). */
export function validateRows(rows: readonly BulkRow[]): CellErrors[] {
  const counts = countSkus(rows);
  return rows.map((r) => validateRow(r, rows, counts));
}

export function errorSummary(errors: CellErrors): string {
  return (Object.entries(errors) as [ColumnKey, string][])
    .map(([k, msg]) => `${COLUMN_BY_KEY[k].label}: ${msg}`)
    .join("\n");
}

/** Satir tamamen bos mu (ice aktarmada atlanir). */
export function isRowEmpty(row: BulkRow): boolean {
  return COLUMN_KEYS.every((k) => !row[k].trim());
}
