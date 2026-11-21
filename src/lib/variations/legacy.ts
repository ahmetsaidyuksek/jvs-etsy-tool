// Eski iki eksenli modelle (beden + renk) genel model arasindaki cevirici ("adapter"). Saf.
//   legacyToModel : eski sutunlar (sizeOptions, colorOptions, cellOverrides, priceVaryOn) -> VariationModel
//   modelToLegacy : VariationModel -> eski gorunum (form, fiyat tablolari, disa aktarim, mockup vb. hala bunu kullanir)
//   rowToModel    : veritabani satiri -> model (variationsJson doluysa o; bossa eski sutunlardan turetilir = geri donus guvenligi)
// Eski sutunlar silinmez; her kayitta model ile birlikte AYNALANIR (modelToLegacyColumns), boylece geri alma mumkundur.
// Eski sizeGroupPrices SUTUNU yalnizca okunur (rowToLegacy: deger fiyatina indirilir, bkz. legacy-groups.ts); yazilirken "[]" olur.
import {
  parseCellOverrides,
  parseColorOptions,
  parseSizeOptions,
  type CellOverride,
  type ColorOption,
  type SizeOption,
} from "@/lib/profiles/types";
import { parseLegacyGroupPrices, pushDownGroupPrices } from "./legacy-groups";
import { parseVariationModel, priceModeIndex, sanitizeModel } from "./model";
import type { PriceMode, Variation, VariationModel } from "./types";

/** Eski profil gorunumu (ProfileDTO'nun beden/renk alanlari). */
export type LegacyVariations = {
  sizeName: string;
  sizes: SizeOption[];
  colorName: string;
  colors: ColorOption[];
  cellOverrides: CellOverride[];
  /** none | size | color | both | variation:2 | null */
  priceVaryOn: string | null;
};

/** Veritabani satirinin ilgili sutunlari (string JSON). */
export type VariationRow = {
  variationsJson?: string | null;
  sizeName: string;
  sizeOptions: string;
  colorName: string;
  colorOptions: string;
  cellOverrides: string;
  priceVaryOn: string | null;
  sizeGroupPrices: string;
};

const pos = (n: number | null | undefined): number | null => (n != null && n > 0 ? n : null);

export function legacyToModel(l: LegacyVariations): VariationModel {
  const variations: Variation[] = [];
  let sizeIdx = -1;
  let colorIdx = -1;
  if (l.sizes.length > 0) {
    sizeIdx = variations.length;
    variations.push({
      name: l.sizeName,
      isColor: false,
      values: l.sizes.map((s) => ({
        value: s.value,
        ...(pos(s.priceCents) != null ? { priceCents: s.priceCents } : {}),
        ...(s.costCents != null ? { costCents: s.costCents } : {}),
      })),
    });
  }
  if (l.colors.length > 0) {
    colorIdx = variations.length;
    variations.push({
      name: l.colorName,
      isColor: true,
      values: l.colors.map((c) => ({
        value: c.value,
        shade: c.shade === "dark" ? "dark" : "light",
        ...(pos(c.priceCents) != null ? { priceCents: c.priceCents } : {}),
        ...(c.costCents != null ? { costCents: c.costCents } : {}),
      })),
    });
  }
  let priceMode: PriceMode | null = null;
  switch (l.priceVaryOn) {
    case "none":
      priceMode = "none";
      break;
    case "size":
      priceMode = sizeIdx >= 0 ? `variation:${sizeIdx}` : "none";
      break;
    case "color":
      priceMode = colorIdx >= 0 ? `variation:${colorIdx}` : "none";
      break;
    case "both":
      priceMode = variations.length > 0 ? "all" : "none";
      break;
    default:
      // null ve taninmayan degerler (eski "variation:2" aynasi dahil: eski gorunumde 3. varyasyon yoktur) = eski davranis
      priceMode = null;
  }
  const combos =
    sizeIdx >= 0 && colorIdx >= 0
      ? l.cellOverrides.map((c) => ({
          keys: [c.size, c.color],
          priceCents: pos(c.priceCents),
          costCents: c.costCents,
          ...(c.enabled === false ? { enabled: false as const } : {}),
        }))
      : [];
  return sanitizeModel({ variations, priceMode, combos });
}

/** Eski gorunumde "beden" ve "renk" ekseni: renk = isColor varyasyonu (yoksa 2. varyasyon), beden = renk olmayan ilk varyasyon. */
export function legacyAxes(model: Pick<VariationModel, "variations">): { size: number; color: number } {
  const v = model.variations;
  let color = v.findIndex((x) => x.isColor);
  if (color < 0 && v.length >= 2) color = 1;
  const size = v.findIndex((_, i) => i !== color);
  return { size, color };
}

export function modelToLegacy(model: VariationModel, names: { sizeName?: string; colorName?: string } = {}): LegacyVariations {
  const { size, color } = legacyAxes(model);
  const sv = size >= 0 ? model.variations[size] : undefined;
  const cv = color >= 0 ? model.variations[color] : undefined;
  const sizes: SizeOption[] = (sv?.values ?? []).map((x) => ({ value: x.value, priceCents: x.priceCents ?? null, costCents: x.costCents ?? null }));
  const colors: ColorOption[] = (cv?.values ?? []).map((x) => ({
    value: x.value,
    shade: x.shade === "dark" ? "dark" : "light",
    ...(x.priceCents != null ? { priceCents: x.priceCents } : {}),
    ...(x.costCents != null ? { costCents: x.costCents } : {}),
  }));
  const cells: CellOverride[] =
    model.variations.length <= 2 && size >= 0 && color >= 0
      ? model.combos.map((c) => ({
          size: c.keys[size],
          color: c.keys[color],
          priceCents: c.priceCents,
          costCents: c.costCents,
          ...(c.enabled === false ? { enabled: false as const } : {}),
        }))
      : [];
  let priceVaryOn: string | null;
  const k = priceModeIndex(model.priceMode);
  if (model.priceMode === null) priceVaryOn = null;
  else if (model.priceMode === "none") priceVaryOn = "none";
  else if (model.priceMode === "all") priceVaryOn = "both";
  else priceVaryOn = k === size ? "size" : k === color ? "color" : "variation:2";
  return {
    sizeName: sv?.name ?? names.sizeName ?? "Size",
    sizes,
    colorName: cv?.name ?? names.colorName ?? "Color",
    colors,
    cellOverrides: cells,
    priceVaryOn,
  };
}

/** Eski gorunum bilgi kaybi var mi (3. varyasyon eski sutunlara sigmaz). */
export function isLegacyLossy(model: Pick<VariationModel, "variations">): boolean {
  return model.variations.length > 2;
}

/** Eski sutunlarin metin (JSON) hali — kayitta modelle birlikte yazilir (geri donus). */
export function modelToLegacyColumns(model: VariationModel, names: { sizeName?: string; colorName?: string } = {}) {
  const l = modelToLegacy(model, names);
  return {
    sizeName: l.sizeName,
    sizeOptions: JSON.stringify(l.sizes.map((s) => ({ value: s.value, priceCents: s.priceCents, costCents: s.costCents }))),
    colorName: l.colorName,
    colorOptions: JSON.stringify(
      l.colors.map((c) => ({
        value: c.value,
        shade: c.shade,
        ...(c.priceCents != null ? { priceCents: c.priceCents } : {}),
        ...(c.costCents != null ? { costCents: c.costCents } : {}),
      })),
    ),
    cellOverrides: JSON.stringify(
      l.cellOverrides.map((c) => ({
        size: c.size,
        color: c.color,
        priceCents: c.priceCents,
        costCents: c.costCents,
        ...(c.enabled === false ? { enabled: false } : {}),
      })),
    ),
    priceVaryOn: l.priceVaryOn,
    // Eski sutun artik kullanilmaz (grup fiyatlari deger fiyatina indirildi); eski okuyucular icin bos dizi
    sizeGroupPrices: "[]",
  };
}

export function rowToLegacy(row: VariationRow): LegacyVariations {
  // Eski beden grubu fiyatlari yalniz "size"/"both" kiplerinde gecerliydi: onlari bedenlerin kendi fiyatina indir
  const usesGroups = row.priceVaryOn === "size" || row.priceVaryOn === "both";
  const sizes = parseSizeOptions(row.sizeOptions);
  return {
    sizeName: row.sizeName,
    sizes: usesGroups ? pushDownGroupPrices(sizes, parseLegacyGroupPrices(row.sizeGroupPrices)) : sizes,
    colorName: row.colorName,
    colors: parseColorOptions(row.colorOptions),
    cellOverrides: parseCellOverrides(row.cellOverrides),
    priceVaryOn: row.priceVaryOn,
  };
}

/** Satirdan model: variationsJson (gercek kaynak) varsa o, yoksa eski sutunlardan turetilir. */
export function rowToModel(row: VariationRow): VariationModel {
  return parseVariationModel(row.variationsJson) ?? legacyToModel(rowToLegacy(row));
}

/** Satirin eski gorunumu: model kaynakliysa modelden (3. varyasyon dusurulur), degilse sutunlar aynen. */
export function rowToLegacyView(row: VariationRow): LegacyVariations {
  const m = parseVariationModel(row.variationsJson);
  return m ? modelToLegacy(m, { sizeName: row.sizeName, colorName: row.colorName }) : rowToLegacy(row);
}
