// Genel varyasyon girdisi (DOLAR) dogrulamasi ve modele (SENT) cevirme. Client ve server tarafinda kullanilir.
import { z } from "zod";
import { toCents, usdPrice } from "@/lib/listing-types";
import { MAX_VARIATIONS, SHADES, type PriceMode, type VariationModel } from "./types";
import { parsePriceMode, sanitizeModel } from "./model";
import { validateModel } from "./limits";

const cost = (label: string) =>
  z.number(`${label} must be numeric`).min(0, "Cost cannot be negative").max(100000).nullable().optional();

const valueInput = z.object({
  value: z.string().trim().min(1, "Value required"),
  /** Yalnizca renk varyasyonunda */
  shade: z.enum(SHADES, "Tone must be light or dark").optional(),
  price: usdPrice("Value price").nullable().optional(),
  cost: cost("Value cost"),
});

const variationInput = z.object({
  name: z.string().trim().min(1, "Variation name required"),
  isColor: z.boolean().default(false),
  values: z.array(valueInput),
});

const comboInput = z.object({
  keys: z.array(z.string().trim().min(1)).min(1).max(MAX_VARIATIONS),
  price: usdPrice("Combination price").nullable().optional(),
  cost: cost("Combination cost"),
  enabled: z.boolean().optional(),
});

export const variationsInputSchema = z
  .object({
    variations: z.array(variationInput).max(MAX_VARIATIONS, `En fazla ${MAX_VARIATIONS} varyasyon eklenebilir`),
    /** "none" | "all" | "variation:<i>" | null (= eski/cikarilir) */
    priceMode: z.string().nullable().optional(),
    combos: z.array(comboInput).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.priceMode != null && parsePriceMode(v.priceMode) === null) {
      ctx.addIssue({ code: "custom", message: "Invalid pricing mode", path: ["priceMode"] });
      return;
    }
    const err = validateModel(inputToModel(v));
    if (err) ctx.addIssue({ code: "custom", message: err, path: ["variations"] });
  });

export type VariationsInput = z.input<typeof variationsInputSchema>;
export type ParsedVariationsInput = z.output<typeof variationsInputSchema>;

const c = (d: number | null | undefined): number | null => (d == null ? null : toCents(d));

/** Dogrulanmis (dolar) girdiyi modele (sent) cevirir; silinen degerlere ait ayarlar atilir. */
export function inputToModel(v: {
  variations: z.input<typeof variationInput>[];
  priceMode?: string | null;
  combos?: z.input<typeof comboInput>[];
}): VariationModel {
  let colorSeen = false;
  const variations = v.variations.map((x) => {
    const isColor = x.isColor === true && !colorSeen;
    if (isColor) colorSeen = true;
    return {
      name: x.name.trim(),
      isColor,
      values: x.values.map((y) => ({
        value: y.value.trim(),
        ...(isColor ? { shade: y.shade === "dark" ? ("dark" as const) : ("light" as const) } : {}),
        ...(y.price != null && toCents(y.price) > 0 ? { priceCents: toCents(y.price) } : {}),
        ...(y.cost != null ? { costCents: toCents(y.cost) } : {}),
      })),
    };
  });
  const priceMode: PriceMode | null = parsePriceMode(v.priceMode ?? null);
  const combos = (v.combos ?? []).map((o) => ({
    keys: o.keys.map((k) => k.trim()),
    priceCents: c(o.price),
    costCents: c(o.cost),
    ...(o.enabled === false ? { enabled: false as const } : {}),
  }));
  return sanitizeModel({ variations, priceMode, combos });
}
