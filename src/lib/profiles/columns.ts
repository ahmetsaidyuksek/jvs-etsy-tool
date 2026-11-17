// Profil ice/disa aktarma sutunlari ve donusumler. Client ve server tarafinda kullanilir.
// Bir satir = bir profil; "name" ile upsert yapilir. Hucre degerleri her zaman metindir.
import {
  formatBool,
  formatList,
  parseBool,
  parseList,
  parseNumber,
} from "@/lib/bulk/columns";
import { WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { profileInputSchema, type ColorOption, type ProfileDTO, type ProfileInput } from "./types";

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
  { key: "title_suffix", required: true, width: 28, description: "Başlığın sonuna eklenen ürün tipi. Başlık = tasarım adı + bu metin (en fazla 100 karakter).", example: "Comfort Colors T-Shirt" },
  { key: "description", required: true, width: 50, description: "Ürün açıklaması (İngilizce). {design} yazan yer tasarım adıyla değişir. En fazla 13000 karakter.", example: "Soft garment-dyed tee featuring the {design} design." },
  { key: "price", required: true, width: 10, numeric: true, description: "Baz satış fiyatı (dolar). Bedenin kendi fiyatı yoksa bu kullanılır.", example: "24.99" },
  { key: "quantity", required: false, width: 10, numeric: true, description: "Stok adedi (0-999). Boşsa 999.", example: "999" },
  { key: "size_name", required: false, width: 14, description: "Beden varyasyonunun adı. Boşsa Size.", example: "Size" },
  { key: "sizes", required: false, width: 30, description: "Virgülle ayrılmış beden listesi, sırayla (en fazla 30).", example: "S, M, L, XL, 2XL" },
  { key: "size_prices", required: false, width: 30, description: "Bedenlere sırayla karşılık gelen fiyatlar (dolar). Boş bırakılan beden baz fiyatı kullanır. Ondalık için nokta kullanın.", example: "24.99, 24.99, 24.99, 24.99, 27.99" },
  { key: "size_costs", required: false, width: 30, description: "Bedenlere sırayla karşılık gelen üretim maliyetleri (dolar). Boş bırakılan beden base_cost kullanır.", example: "11.50, 11.50, 11.50, 11.50, 13.00" },
  { key: "color_name", required: false, width: 14, description: "Renk varyasyonunun adı. Boşsa Color.", example: "Color" },
  { key: "light_colors", required: false, width: 40, description: "Virgülle ayrılmış AÇIK renkli kıyafetler. Koyu mürekkepli tasarımlar yalnızca bunlara basılır.", example: "White, Ivory, Butter" },
  { key: "dark_colors", required: false, width: 40, description: "Virgülle ayrılmış KOYU renkli kıyafetler. Açık mürekkepli tasarımlar yalnızca bunlara basılır.", example: "Black, Navy, Forest Green" },
  { key: "taxonomy_id", required: false, width: 12, numeric: true, description: "Etsy kategori (taxonomy) ID'si. Boşsa Ayarlar'daki varsayılan kullanılır.", example: "1063" },
  { key: "shipping_profile_id", required: false, width: 18, description: "Etsy kargo profili ID'si. Boşsa Ayarlar'daki varsayılan kullanılır.", example: "123456789" },
  { key: "return_policy_id", required: false, width: 18, description: "Etsy iade politikası ID'si. Boşsa Ayarlar'daki varsayılan kullanılır.", example: "987654321" },
  { key: "readiness_state_id", required: false, width: 18, description: "Etsy hazırlık süresi (processing profile) ID'si. Boşsa Ayarlar'daki varsayılan kullanılır.", example: "555555555" },
  { key: "production_partner_ids", required: false, width: 22, description: "Virgülle ayrılmış Etsy üretim ortağı ID'leri.", example: "111, 222" },
  { key: "materials", required: false, width: 24, description: "Virgülle ayrılmış malzemeler (en fazla 13).", example: "cotton, ink" },
  { key: "who_made", required: false, width: 14, description: `Kim yaptı. Boşsa i_did. Seçenekler: ${WHO_MADE.join(", ")}.`, example: "i_did" },
  { key: "when_made", required: false, width: 16, description: "Ne zaman yapıldı. Boşsa made_to_order. Seçenekler: made_to_order, 2020_2026, 2010_2019, ...", example: "made_to_order" },
  { key: "is_digital", required: false, width: 12, description: "Dijital ürün mü? TRUE veya FALSE. Boşsa FALSE.", example: "FALSE" },
  { key: "base_cost", required: false, width: 12, numeric: true, description: "Baz üretim maliyeti (dolar). Kâr hesabında, kendi maliyeti olmayan bedenler için kullanılır.", example: "11.50" },
  { key: "buyer_shipping", required: false, width: 14, numeric: true, description: "Alıcının ödediği kargo ücreti (dolar). Yalnızca Etsy ücret/kâr hesabında kullanılır.", example: "0" },
  { key: "notes", required: false, width: 30, description: "Kendi notlarınız (Etsy'ye gönderilmez).", example: "Sadece yaz sezonu" },
] as const satisfies readonly ProfileColumn[];

export type ProfileColumnKey = (typeof PROFILE_COLUMNS)[number]["key"];
export const PROFILE_COLUMN_KEYS = PROFILE_COLUMNS.map((c) => c.key) as ProfileColumnKey[];
export const PROFILE_REQUIRED_KEYS = PROFILE_COLUMNS.filter((c) => c.required).map((c) => c.key) as ProfileColumnKey[];
export type ProfileRow = Record<ProfileColumnKey, string>;

export function emptyProfileRow(): ProfileRow {
  return Object.fromEntries(PROFILE_COLUMN_KEYS.map((k) => [k, ""])) as ProfileRow;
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

// --- DTO -> satir -----------------------------------------------------------

export function rowFromProfile(p: ProfileDTO): ProfileRow {
  const row = emptyProfileRow();
  row.name = p.name;
  row.title_suffix = p.titleSuffix;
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

  if (errors.length > 0) return { ok: false, errors };

  const input: ProfileInput = {
    name: row.name,
    titleSuffix: row.title_suffix,
    description: row.description,
    price: price as number, // undefined ise zod "Baz fiyat gerekli" der
    quantity: quantity ?? undefined,
    sizeName: row.size_name.trim() || undefined,
    sizes,
    colorName: row.color_name.trim() || undefined,
    colors,
    taxonomyId: taxonomy ?? null,
    shippingProfileId: row.shipping_profile_id.trim() || null,
    returnPolicyId: row.return_policy_id.trim() || null,
    readinessStateId: row.readiness_state_id.trim() || null,
    productionPartnerIds: parseList(row.production_partner_ids),
    materials: parseList(row.materials).map((m) => m.toLowerCase()),
    whoMade: (who || undefined) as ProfileInput["whoMade"],
    whenMade: (when || undefined) as ProfileInput["whenMade"],
    isDigital: digital === true,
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
