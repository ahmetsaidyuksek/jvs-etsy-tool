import { isCatalogTaxonomySelection } from "./taxonomy-tree";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EtsySellerTaxonomyNode } from "./types";
import { flattenTaxonomyTree, searchTaxonomyTree } from "./taxonomy-tree";

const node = (id: number, name: string, children: EtsySellerTaxonomyNode[] = []): EtsySellerTaxonomyNode => ({ id, name, level: 0, parent_id: null, children });
const tree = flattenTaxonomyTree([node(1, "Clothing", [node(2, "Women", [node(3, "T-shirts")]), node(4, "Men", [node(5, "T-shirts")])]), node(6, "Art")]);

test("preserves parent and ancestor IDs for the full seller hierarchy", () => {
  assert.equal(tree.length, 6);
  assert.deepEqual(tree.find((s) => s.id === 3), { id: 3, name: "T-shirts", path: "Clothing > Women > T-shirts", parentId: 2, ancestorIds: [1, 2] });
  assert.deepEqual(tree.filter((s) => s.parentId === 1).map((s) => s.id), [2, 4]);
  assert.deepEqual(tree.filter((s) => s.parentId === null).map((s) => s.id), [1, 6]);
});

test("search distinguishes repeated names by full path or ID", () => {
  assert.deepEqual(searchTaxonomyTree(tree, "t-shirts").map((s) => s.id), [3, 5]);
  assert.deepEqual(searchTaxonomyTree(tree, "women t-shirts").map((s) => s.id), [3]);
  assert.deepEqual(searchTaxonomyTree(tree, "#5").map((s) => s.id), [5]);
  assert.deepEqual(searchTaxonomyTree(tree, "missing"), []);
});

test("catalog selection accepts only roots and descendants of the selected Etsy root", () => {
  const root = { id: 1, name: "Clothing", path: "Clothing", parentId: null, ancestorIds: [] };
  const child = { id: 2, name: "T-shirts", path: "Clothing > Tops > T-shirts", parentId: 3, ancestorIds: [1, 3] };
  assert.equal(isCatalogTaxonomySelection(root, null), true);
  assert.equal(isCatalogTaxonomySelection(child, null), false);
  assert.equal(isCatalogTaxonomySelection(child, 1), true);
  assert.equal(isCatalogTaxonomySelection(child, 5), false);
  assert.equal(isCatalogTaxonomySelection(root, 1), false);
});
