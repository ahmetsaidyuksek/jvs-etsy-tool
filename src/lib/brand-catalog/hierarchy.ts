import type { TaxonomyTreeNode } from "@/lib/etsy/taxonomy-tree";
import type { SubcategoryCard } from "./subcategories";

/** Imported descendants are stored by Etsy ID. Project their full paths without
 * moving legacy records or introducing artificial categories. */
export type CatalogBranch = {
  key: string;
  localId: string | null;
  taxonomyId: number | null;
  name: string;
  directModels: number;
  models: number;
  children: CatalogBranch[];
};

export function buildCatalogHierarchy(root: { id: string; name: string; taxonomyId: number | null }, saved: readonly SubcategoryCard[], taxonomy: readonly TaxonomyTreeNode[]): CatalogBranch {
  const tree: CatalogBranch = { key: root.id, localId: root.id, taxonomyId: root.taxonomyId, name: root.name, directModels: 0, models: 0, children: [] };
  const index = new Map(taxonomy.map((n) => [n.id, n]));
  const branches = new Map<string, CatalogBranch>();
  for (const sub of saved) {
    const node = sub.taxonomyId === null ? undefined : index.get(sub.taxonomyId);
    const path = node && root.taxonomyId !== null && node.ancestorIds.includes(root.taxonomyId)
      ? [...node.ancestorIds.slice(node.ancestorIds.indexOf(root.taxonomyId) + 1), node.id]
      : [];
    let parent = tree;
    for (const id of path) {
      const entry = index.get(id);
      if (!entry) continue;
      const key = `etsy:${id}`;
      let branch = branches.get(key);
      if (!branch) {
        branch = { key, localId: null, taxonomyId: id, name: entry.name, directModels: 0, models: 0, children: [] };
        parent.children.push(branch);
        branches.set(key, branch);
      }
      parent = branch;
    }
    if (parent === tree || parent.localId !== null) {
      // A retired taxonomy ID, custom legacy row, or historical duplicate remains reachable.
      parent = { key: `local:${sub.id}`, localId: sub.id, taxonomyId: sub.taxonomyId, name: sub.name, directModels: 0, models: 0, children: [] };
      tree.children.push(parent);
    }
    parent.localId = sub.id;
    parent.directModels = sub.models;
  }
  function sum(branch: CatalogBranch): number {
    branch.children.sort((a, b) => a.name.localeCompare(b.name));
    branch.models = branch.directModels + branch.children.reduce((total, child) => total + sum(child), 0);
    return branch.models;
  }
  sum(tree);
  return tree;
}

export function findCatalogPath(root: CatalogBranch, predicate: (branch: CatalogBranch) => boolean): CatalogBranch[] | null {
  if (predicate(root)) return [root];
  for (const child of root.children) {
    const path = findCatalogPath(child, predicate);
    if (path) return [root, ...path];
  }
  return null;
}

export function catalogBranchHref(rootId: string, branch: CatalogBranch): string {
  const base = `/catalog?cat=${encodeURIComponent(rootId)}`;
  if (branch.localId === rootId) return base;
  return branch.localId ? `${base}&sub=${encodeURIComponent(branch.localId)}` : `${base}&node=${branch.taxonomyId}`;
}

export function catalogDescendantIds(branch: CatalogBranch): string[] {
  return [...(branch.localId ? [branch.localId] : []), ...branch.children.flatMap(catalogDescendantIds)];
}

// Rows are already limited to the root category by the catalog query.
export function modelsForBranch<T extends {subcategoryId?: string | null}>(rows:T[], branch:CatalogBranch, rootId:string) {
  if (branch.key==="unassigned") return rows.filter(m=>!m.subcategoryId);
  if (branch.localId===rootId) return rows;
  const included=new Set(catalogDescendantIds(branch));
  return rows.filter(m=>m.subcategoryId && included.has(m.subcategoryId));
}
