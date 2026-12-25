import { z } from "zod";
import { enabledCount } from "@/lib/variations/combos";
import { sanitizeModel } from "@/lib/variations/model";
import type { VariationModel } from "@/lib/variations/types";

export const variationChoiceSchema = z.array(z.object({
  axis: z.string().min(1),
  values: z.array(z.string().min(1)).min(1),
}).strict()).max(3);
export type VariationChoice = z.infer<typeof variationChoiceSchema>;
export type VariationSource = { id: string; name: string; choice: VariationChoice | null };

export const axisKey = (axis: { name: string; isColor: boolean }) => JSON.stringify([axis.name, axis.isColor]);
export function selectValues(model: VariationModel, selections: string[][]): VariationChoice {
  const choice = model.variations.map((axis, i) => {
    const input = selections[i] ?? [];
    const selected = new Set(input);
    const values = axis.values.map(v => v.value).filter(v => selected.has(v));
    if (input.length !== selected.size || !values.length || values.length !== selected.size) throw Error("Invalid variation selection");
    return { axis: axisKey(axis), values };
  });
  if (!choice.length || selections.length !== choice.length || !applySelection(model, choice)) throw Error("No active combinations");
  return choice;
}

/** Preserve axis order, shade, prices, and disabled cells. A changed template must
 * never silently restore a color the shop deliberately stopped offering. */
export function applySelection(model: VariationModel, choice: VariationChoice): VariationModel | null {
  if (choice.length !== model.variations.length) return null;
  const variations = model.variations.map((axis, i) => {
    const selected = new Set(choice[i].values);
    const values = axis.values.filter(v => selected.has(v.value));
    if (choice[i].axis !== axisKey(axis) || !values.length || values.length !== selected.size || values.length !== choice[i].values.length) {
      return { ...axis, values: [] };
    }
    return { ...axis, values };
  });
  if (variations.some(v => !v.values.length)) return null;
  const result = sanitizeModel({ ...model, variations });
  return enabledCount(result) > 0 ? result : null;
}

export function resolveSelection(local: VariationChoice | undefined, groups: VariationSource[]) {
  if (local !== undefined) return { choice: local, conflict: false };
  const defaults = groups.filter(g => g.choice !== null);
  const unique = new Set(defaults.map(g => JSON.stringify(g.choice)));
  return { choice: unique.size === 1 ? defaults[0].choice : undefined, conflict: unique.size > 1 };
}

export function needsVariationChoice(profile: object) {
  return "shopChoiceRequired" in profile && profile.shopChoiceRequired === true;
}
