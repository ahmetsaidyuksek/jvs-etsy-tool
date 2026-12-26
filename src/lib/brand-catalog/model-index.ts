/** Lightweight data for the catalog-wide model browser. */
export type ModelIndexRow = {
  id: string;
  name: string;
  code: string;
  kind: string;
  ageGroup: string;
  categoryId: string;
  category: string;
  subcategoryId?: string | null;
  subcategory?: string | null;
  brandId: string;
  brand: string;
  taxonomyId: number | null;
  colorCount: number;
  imageId?: string;
  createdAt: string;
  updatedAt: string;
};

export const MODEL_SORTS = ["nameAsc", "nameDesc", "code", "newest", "updated", "colors"] as const;
export type ModelSort = typeof MODEL_SORTS[number];
export type ModelFilters = {
  query: string;
  categoryId: string;
  subcategoryId: string;
  subcategoryIds?: readonly string[];
  brandId: string;
  brandIds?: readonly string[];
  kind: string;
  ageGroup: string;
  taxonomy: "" | "mapped" | "unmapped";
  sort: ModelSort;
};

export const EMPTY_MODEL_FILTERS: ModelFilters = {
  query: "", categoryId: "", subcategoryId: "", brandId: "", kind: "", ageGroup: "", taxonomy: "", sort: "nameAsc",
};

const normalize = (value: string) => value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
export function filterModels(rows: readonly ModelIndexRow[], filters: ModelFilters, locale = "en") {
  const terms = normalize(filters.query.trim()).split(/\s+/).filter(Boolean);
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  const result = rows.filter((m) => {
    const text = normalize([m.name, m.code, m.category, m.subcategory ?? "", m.brand, m.kind, m.taxonomyId ?? ""].join(" "));
    return terms.every((term) => text.includes(term))
      && (!filters.categoryId || m.categoryId === filters.categoryId)
      && (!filters.subcategoryId || (filters.subcategoryId === "unassigned" ? !m.subcategoryId : (filters.subcategoryIds ? filters.subcategoryIds.includes(m.subcategoryId ?? "") : m.subcategoryId === filters.subcategoryId)))
      && (!filters.brandId || (filters.brandIds ? filters.brandIds.includes(m.brandId) : m.brandId === filters.brandId))
      && (!filters.kind || m.kind === filters.kind)
      && (!filters.ageGroup || m.ageGroup === filters.ageGroup)
      && (!filters.taxonomy || (filters.taxonomy === "mapped" ? m.taxonomyId !== null : m.taxonomyId === null));
  });
  const byName = (a: ModelIndexRow, b: ModelIndexRow) => collator.compare(a.name, b.name) || collator.compare(a.code, b.code) || a.id.localeCompare(b.id);
  return result.sort((a, b) => {
    switch (filters.sort) {
      case "nameDesc": return -byName(a, b);
      case "code": return (a.code ? (b.code ? collator.compare(a.code, b.code) : -1) : (b.code ? 1 : 0)) || byName(a, b);
      case "newest": return b.createdAt.localeCompare(a.createdAt) || byName(a, b);
      case "updated": return b.updatedAt.localeCompare(a.updatedAt) || byName(a, b);
      case "colors": return b.colorCount - a.colorCount || byName(a, b);
      default: return byName(a, b);
    }
  });
}
