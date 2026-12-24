import type { EtsySellerTaxonomyNode } from "./types";

export type TaxonomyTreeNode = {
  id: number;
  name: string;
  path: string;
  parentId: number | null;
  ancestorIds: number[];
};

/** Preserve the actual Etsy node IDs and hierarchy, even when labels repeat. */
export function flattenTaxonomyTree(nodes: readonly EtsySellerTaxonomyNode[]): TaxonomyTreeNode[] {
  const result: TaxonomyTreeNode[] = [];
  const seen = new Set<number>();
  function visit(rows: readonly EtsySellerTaxonomyNode[], ancestors: TaxonomyTreeNode[]) {
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      const node = {
        id: row.id,
        name: row.name,
        path: [...ancestors.map((a) => a.name), row.name].join(" > "),
        parentId: ancestors.at(-1)?.id ?? null,
        ancestorIds: ancestors.map((a) => a.id),
      };
      result.push(node);
      visit(row.children ?? [], [...ancestors, node]);
    }
  }
  visit(nodes, []);
  return result;
}

export function searchTaxonomyTree(nodes: readonly TaxonomyTreeNode[], query: string): TaxonomyTreeNode[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return nodes.filter((node) => words.every((word) => node.path.toLowerCase().includes(word) || String(node.id) === word.replace(/^#/, "")));
}

/** Catalog roots must be Etsy roots; subcategories must be true descendants. */
export function isCatalogTaxonomySelection(node: TaxonomyTreeNode, parentTaxonomyId: number | null) {
  return parentTaxonomyId === null ? node.parentId === null : node.ancestorIds.includes(parentTaxonomyId);
}
