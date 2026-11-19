// Eski (beden x renk) cozumleme ile genel modelin AYNI sonucu verdigini dogrular. Saf.
// Testlerde ve scripts/migrate-variations.ts'de kullanilir: donusum yalnizca tum hucreler birebir ayniysa yazilir.
import { listCells as legacyListCells } from "@/lib/profiles/matrix";
import { listCells } from "./combos";
import { legacyToModel, modelToLegacy, type LegacyVariations } from "./legacy";

export type ParityInput = { legacy: LegacyVariations; priceCents: number; baseCostCents: number | null };

/** Bulunan farklarin aciklamalari (bos dizi = birebir ayni). */
export function compareLegacyAndModel({ legacy, priceCents, baseCostCents }: ParityInput): string[] {
  const issues: string[] = [];
  const model = legacyToModel(legacy);
  const legacyCells = legacyListCells(
    {
      price: priceCents,
      baseCostCents,
      sizes: legacy.sizes,
      cellOverrides: legacy.cellOverrides,
      colors: legacy.colors,
      priceVaryOn: legacy.priceVaryOn as never,
      sizeGroupPrices: legacy.sizeGroupPrices,
    },
    legacy.colors,
  );
  const generic = listCells(model, { priceCents, costCents: baseCostCents });
  if (legacyCells.length !== generic.length) {
    return [`kombinasyon sayisi farkli: eski ${legacyCells.length}, genel ${generic.length}`];
  }
  legacyCells.forEach((a, i) => {
    const b = generic[i];
    const keys = [a.size, a.color].filter((k) => k !== "");
    const label = keys.join(" | ");
    if (keys.join("\u0001") !== b.keys.join("\u0001")) issues.push(`anahtar farkli: ${label} / ${b.keys.join(" | ")}`);
    if (a.priceCents !== b.priceCents) issues.push(`fiyat farkli (${label}): ${a.priceCents} / ${b.priceCents}`);
    if (a.costCents !== b.costCents) issues.push(`maliyet farkli (${label}): ${a.costCents} / ${b.costCents}`);
    if (a.enabled !== b.enabled) issues.push(`etkin farkli (${label}): ${a.enabled} / ${b.enabled}`);
    if (a.priceOverridden !== b.priceOverridden) issues.push(`fiyat-ozel isareti farkli (${label})`);
    if (a.costOverridden !== b.costOverridden) issues.push(`maliyet-ozel isareti farkli (${label})`);
  });
  // Gidis-donus: model -> eski gorunum -> model ayni modeli vermeli
  const again = legacyToModel(modelToLegacy(model, { sizeName: legacy.sizeName, colorName: legacy.colorName }));
  if (JSON.stringify(again) !== JSON.stringify(model)) issues.push("gidis-donus (model -> eski -> model) ayni degil");
  return issues;
}
