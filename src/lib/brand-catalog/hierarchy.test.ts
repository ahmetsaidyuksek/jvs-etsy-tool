import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCatalogHierarchy, findCatalogPath, catalogBranchHref, catalogDescendantIds } from "./hierarchy";
import type { TaxonomyTreeNode } from "../etsy/taxonomy-tree";

const nodes: TaxonomyTreeNode[] = [
  {id: 1, name: "Clothing", path: "Clothing", parentId: null, ancestorIds: []},
  {id: 2, name: "Adult", path: "Clothing > Adult", parentId: 1, ancestorIds: [1]},
  {id: 3, name: "Tops", path: "Clothing > Adult > Tops", parentId: 2, ancestorIds: [1,2]},
  {id: 4, name: "T-shirts", path: "Clothing > Adult > Tops > T-shirts", parentId: 3, ancestorIds: [1,2,3]},
  {id: 5, name: "Kids", path: "Clothing > Kids", parentId: 1, ancestorIds: [1]},
  {id: 6, name: "T-shirts", path: "Clothing > Kids > T-shirts", parentId: 5, ancestorIds: [1,5]},
];
const root = {id: "root", name: "Clothing", taxonomyId: 1};
test("deep selections build navigable ancestors without duplicating equal labels", () => {
  const tree = buildCatalogHierarchy(root, [
    {id: "adult-tee", name: "T-shirts", taxonomyId: 4, models: 3},
    {id: "kids-tee", name: "T-shirts (#6)", taxonomyId: 6, models: 1},
    {id: "tops", name: "Tops", taxonomyId: 3, models: 2},
  ], nodes);
  assert.equal(tree.models, 6);
  assert.deepEqual(tree.children.map(x => x.name), ["Adult", "Kids"]);
  const path = findCatalogPath(tree, b => b.localId === "adult-tee")!;
  assert.deepEqual(path.map(b => b.name), ["Clothing", "Adult", "Tops", "T-shirts"]);
  assert.equal(path[1].models, 5);
  assert.equal(path[2].directModels, 2);
  assert.equal(catalogBranchHref("root", path[1]), "/catalog?cat=root&node=2");
  assert.equal(catalogBranchHref("root", path[3]), "/catalog?cat=root&sub=adult-tee");
  assert.deepEqual(catalogDescendantIds(path[1]), ["tops", "adult-tee"]);
});
test("offline or retired selections keep existing records accessible", () => {
  const tree = buildCatalogHierarchy(root, [{id:"old",name:"Old",taxonomyId:99,models:2}], []);
  assert.equal(tree.children[0].localId,"old");
  assert.equal(tree.models,2);
});
