// Test yardimcisi: uretimdeki "Comfort Colors 1717" bicimli profil (20 beden / 4 grup x 20 renk, "both" kipi, 174 devre disi kombinasyon).
import type { CellOverride, ColorOption, SizeOption } from "@/lib/profiles/types";
import type { LegacyGroupPrice } from "@/lib/variations/legacy-groups";
import type { LegacyVariations, VariationRow } from "@/lib/variations/legacy";

export const GROUPS = ["Short Sleeve", "Long Sleeve", "Sweatshirt", "Youth"];
export const SIZES = GROUPS.flatMap((g) => ["XS", "S", "M", "L", "XL"].map((s) => `${g} / ${s}`));
export const COLORS = Array.from({ length: 20 }, (_, i) => `Color ${i + 1}`);

/** ESKI grup fiyatlari (grup ozelligi kaldirildi; uretimdeki sizeGroupPrices sutunu / variationsJson.groupPrices bicimi). */
export const PRODUCTION_GROUP_PRICES: LegacyGroupPrice[] = [
  { group: "Short Sleeve", priceCents: 2499, costCents: 1150 },
  { group: "Long Sleeve", priceCents: 2999, costCents: null },
  { group: "Sweatshirt", priceCents: null, costCents: 1800 },
];

/** Uretim profilinin ESKI veritabani satiri: grup fiyatlari sizeGroupPrices sutununda (variationsJson yok). */
export function productionRow(mode: string | null): VariationRow {
  const l = productionLegacy(mode);
  return {
    variationsJson: null,
    sizeName: l.sizeName,
    sizeOptions: JSON.stringify(l.sizes),
    colorName: l.colorName,
    colorOptions: JSON.stringify(l.colors),
    cellOverrides: JSON.stringify(l.cellOverrides),
    priceVaryOn: l.priceVaryOn,
    sizeGroupPrices: JSON.stringify(PRODUCTION_GROUP_PRICES),
  };
}

/** Uretimdeki "Comfort Colors 1717" bicimi: 20 beden (4 grup) x 20 renk, "both" kipi, 174 devre disi kombinasyon. */
export function productionLegacy(mode: string | null): LegacyVariations {
  const sizes: SizeOption[] = SIZES.map((value, i) => ({
    value,
    priceCents: i % 7 === 3 ? 2500 + i * 10 : null,
    costCents: i % 5 === 1 ? 1100 + i : null,
  }));
  const colors: ColorOption[] = COLORS.map((value, i) => ({
    value,
    shade: i % 2 === 0 ? "light" : "dark",
    ...(i % 6 === 0 ? { priceCents: 2699 } : {}),
    ...(i % 4 === 1 ? { costCents: 1250 } : {}),
  }));
  const cells: CellOverride[] = [];
  let n = 0;
  for (let si = 0; si < SIZES.length && n < 174; si++) {
    for (let ci = 0; ci < COLORS.length && n < 174; ci++) {
      if ((si * 7 + ci * 3) % 5 === 0) {
        cells.push({ size: SIZES[si], color: COLORS[ci], priceCents: null, costCents: null, enabled: false });
        n++;
      }
    }
  }
  // 174'e tamamla
  for (let si = 0; si < SIZES.length && n < 174; si++) {
    for (let ci = 0; ci < COLORS.length && n < 174; ci++) {
      if (!cells.some((c) => c.size === SIZES[si] && c.color === COLORS[ci])) {
        cells.push({ size: SIZES[si], color: COLORS[ci], priceCents: null, costCents: null, enabled: false });
        n++;
      }
    }
  }
  // fiyat/maliyet ozel hucreler (anahtar basina tek ayar; bir kismi devre disi hucrelerin ustunde)
  const put = (si: number, ci: number, o: Partial<CellOverride>) => {
    const i = cells.findIndex((c) => c.size === SIZES[si] && c.color === COLORS[ci]);
    const cell: CellOverride = { size: SIZES[si], color: COLORS[ci], priceCents: null, costCents: null, ...o };
    if (i >= 0) cells[i] = { ...cells[i], ...o };
    else cells.push(cell);
  };
  put(2, 3, { priceCents: 3333, costCents: 1500 });
  put(9, 8, { priceCents: 3499 });
  put(11, 1, { costCents: 1999 });
  put(0, 0, { priceCents: 2222 }); // devre disi + fiyatli
  return { sizeName: "Size", sizes, colorName: "Color", colors, cellOverrides: cells, priceVaryOn: mode };
}


export type OldCell = { priceCents: number; costCents: number | null; enabled: boolean };

/**
 * ESKI cozum (grup ozelligi kaldirilmadan ONCE, profiles/matrix.ts effectiveCell): regresyon testlerinin referansi.
 *   null: hucre > beden > baz | none: baz | size: beden > beden grubu > baz | color: renk > baz | both: hucre > beden > grup > renk > baz
 */
export function oldEffectiveCell(
  l: LegacyVariations,
  groups: readonly LegacyGroupPrice[],
  base: { priceCents: number; costCents: number | null },
  size: string,
  color: string,
  colors: readonly ColorOption[] = l.colors,
): OldCell {
  const ov = l.cellOverrides.find((c) => c.size === size && c.color === color);
  const sz = l.sizes.find((s) => s.value === size);
  const i = size.indexOf(" / ");
  const gname = i < 0 ? null : size.slice(0, i).trim() || null;
  const gp = gname ? groups.find((g) => g.group === gname) : undefined;
  const col = colors.find((c) => c.value === color);
  const enabled = ov?.enabled !== false;
  switch (l.priceVaryOn) {
    case "none":
      return { priceCents: base.priceCents, costCents: base.costCents, enabled };
    case "size":
      return { priceCents: sz?.priceCents ?? gp?.priceCents ?? base.priceCents, costCents: sz?.costCents ?? gp?.costCents ?? base.costCents, enabled };
    case "color":
      return { priceCents: col?.priceCents ?? base.priceCents, costCents: col?.costCents ?? base.costCents, enabled };
    case "both":
      return {
        priceCents: ov?.priceCents ?? sz?.priceCents ?? gp?.priceCents ?? col?.priceCents ?? base.priceCents,
        costCents: ov?.costCents ?? sz?.costCents ?? gp?.costCents ?? col?.costCents ?? base.costCents,
        enabled,
      };
    default:
      return { priceCents: ov?.priceCents ?? sz?.priceCents ?? base.priceCents, costCents: ov?.costCents ?? sz?.costCents ?? base.costCents, enabled };
  }
}
