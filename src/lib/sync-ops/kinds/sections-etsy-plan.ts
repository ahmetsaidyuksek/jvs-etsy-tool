import { buildPlan, type SyncPlan, type SyncPlanItem } from "../types";

type Entry = { id: string; title: string };

// Confirm a complete, shop-bound snapshot. Never infer a design-folder link
// from its name and never apply a partial snapshot as a full replacement.
export function planSectionsEtsy(input: {
  shopRecordId: string;
  local: Entry[] | null;
  remote: Entry[];
}): SyncPlan {
  const { local, remote, shopRecordId } = input;
  const previous = new Map(local?.map(row => [row.id, row.title]));
  const items: SyncPlanItem[] = remote.map(row => ({
    id: "remote:" + row.id,
    action: previous.get(row.id) === row.title ? "unchanged" : "update",
    label: row.title,
    detail: "#" + row.id,
    informational: true,
  }));
  const current = new Set(remote.map(row => row.id));
  for (const row of local ?? []) {
    if (!current.has(row.id)) items.push({
      id: "missing:" + row.id, action: "mark-missing", label: row.title, detail: "#" + row.id, informational: true,
    });
  }
  if (local === null || items.some(item => item.action !== "unchanged")) {
    items.unshift({
      id: "refresh:" + shopRecordId, action: "update", label: "Etsy → Sections",
      detail: String(remote.length),
    });
  }
  return buildPlan("sections-etsy", "Etsy → Sections", items);
}
