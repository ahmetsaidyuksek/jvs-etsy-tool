import { applySelection, resolveSelection, variationChoiceSchema, type VariationChoice, type VariationSource } from "./shop-variations";
import { listCells } from "@/lib/variations/combos";
import { modelToLegacyColumns, rowToModel, type VariationRow } from "@/lib/variations/legacy";
import { priceModeIndex, serializeVariationModel } from "@/lib/variations/model";
import type { VariationModel } from "@/lib/variations/types";

export type ShopAmounts = Record<string, { priceCents?: number; costCents?: number }>;

export function amountRows(model: VariationModel, price: number, cost: number | null) {
  if (model.priceMode === "none" || !model.variations.length) return [];
  const index = priceModeIndex(model.priceMode);
  const axis = index === null ? undefined : model.variations[index];
  if (axis) {
    return axis.values.map(v => ({
      key: JSON.stringify([axis.name, v.value]),
      label: axis.name + " · " + v.value,
      priceCents: v.priceCents ?? price,
      costCents: v.costCents ?? cost,
    }));
  }
  const names = model.variations.map(v => v.name);
  return listCells(model, { priceCents: price, costCents: cost }).filter(c => c.enabled).map(c => ({
    key: JSON.stringify([names, c.keys]),
    label: c.keys.join(" / "),
    priceCents: c.priceCents,
    costCents: c.costCents,
  }));
}

function applyAmounts(row: VariationRow & { price: number; baseCostCents: number | null }, amounts: ShopAmounts) {
  const model = rowToModel(row);
  const axis = priceModeIndex(model.priceMode);
  if (axis !== null) {
    const variation = model.variations[axis];
    if (!variation) return;
    for (const value of variation.values) Object.assign(value, amounts[JSON.stringify([variation.name, value.value])]);
  } else if (model.priceMode !== "none") {
    const names = model.variations.map(v => v.name);
    const existing = new Map(model.combos.map(combo => [JSON.stringify(combo.keys), combo]));
    for (const cell of listCells(model, { priceCents: row.price, costCents: row.baseCostCents })) {
      const patch = amounts[JSON.stringify([names, cell.keys])];
      if (!patch || !cell.enabled) continue;
      const combo = existing.get(JSON.stringify(cell.keys));
      if (combo) Object.assign(combo, patch);
      else model.combos.push({ keys: cell.keys, priceCents: null, costCents: null, ...patch });
    }
  }
  Object.assign(row, modelToLegacyColumns(model, row), { variationsJson: serializeVariationModel(model) });
}

// Overrides use ListingProfile storage units (cents and serialized arrays).
export const shopFields = [
  "titleTemplate", "description", "tags", "price", "baseCostCents", "buyerShippingCents", "quantity",
  "shippingProfileId", "returnPolicyId", "readinessStateId", "productionPartnerIds",
  "whoMade", "whenMade", "taxonomyId",
] as const;

export type ShopField = typeof shopFields[number];
export type ShopOverrides = Partial<Record<ShopField, string | number | null>> & { amounts?: ShopAmounts; choice?: VariationChoice };

export function readShopOverrides(json: string): ShopOverrides {
  const parsed = JSON.parse(json);
  const result: ShopOverrides = {};
  for (const key of shopFields) {
    if (Object.hasOwn(parsed, key)) result[key] = parsed[key];
  }
  if (Object.hasOwn(parsed, "choice")) result.choice = variationChoiceSchema.parse(parsed.choice);
  if (parsed.amounts) result.amounts = parsed.amounts;
  return result;
}

export function applyShopProfileConfig<T extends object>(profile: T, overrides: string, defaults: VariationSource[] = []): T {
  const result = { ...profile };
  const patch = readShopOverrides(overrides);
  for (const key of shopFields) {
    // Respect the projection on partial Prisma reads.
    if (Object.hasOwn(profile, key) && Object.hasOwn(patch, key)) {
      Object.assign(result, { [key]: patch[key] });
    }
  }
  if (patch.amounts && "sizeOptions" in result && "colorOptions" in result) {
    applyAmounts(result as unknown as VariationRow & { price: number; baseCostCents: number | null }, patch.amounts);
  }
  const { choice, conflict } = resolveSelection(patch.choice, defaults);
  if ((choice || conflict) && "sizeOptions" in result && "colorOptions" in result) {
    const row = result as unknown as VariationRow;
    const selected = choice?.length ? applySelection(rowToModel(row), choice) : null;
    if (!selected && (choice?.length || conflict)) Object.assign(result, { shopChoiceRequired: true });
    if (selected) {
      const columns = { ...modelToLegacyColumns(selected, row), variationsJson: serializeVariationModel(selected) };
      for (const [key, value] of Object.entries(columns)) {
        if (Object.hasOwn(profile, key)) Object.assign(result, { [key]: value });
      }
    }
  }
  return result;
}
