import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { idsOf } from "@/lib/shop-groups";
import { variationChoiceSchema, type VariationSource } from "./shop-variations";

const prefix = (workspaceId: string) => "variation-defaults:v1:" + encodeURIComponent(workspaceId) + ":";
export const defaultKey = (workspaceId: string, profileId: string, groupId: string) =>
  prefix(workspaceId) + encodeURIComponent(profileId) + ":" + encodeURIComponent(groupId);

// A group default applies only while the group has an explicit, live link to
// this profile. Direct shop shares do not confer access to other groups.
export async function groupVariationSources(
  db: Prisma.TransactionClient, workspaceId: string, shopRecordId: string, homeProfileId?: string,
) {
  const found = new Map<string, VariationSource[]>();
  const groups = await db.shopGroup.findMany({ where: { workspaceId }, select: { id: true, name: true, shopIds: true } });
  const eligible = groups.filter(g => homeProfileId || idsOf(g.shopIds).includes(shopRecordId));
  if (!eligible.length) return found;
  const links = await db.resourceGrant.findMany({
    where: { workspaceId, kind: "ListingProfile", resourceId: homeProfileId, target: { in: eligible.map(g => "group:" + g.id) } },
    select: { target: true, resourceId: true },
  });
  if (!links.length) return found;
  const ids = new Map(eligible.map(g => ["group:" + g.id, g]));
  const keys = links.map(link => defaultKey(workspaceId, link.resourceId, ids.get(link.target)!.id));
  const settings = await db.setting.findMany({
    where: { workspaceId, key: { in: keys } }, select: { key: true, value: true },
  });
  const values = new Map(settings.map(r => [r.key, r.value]));
  for (const row of links) {
    const group = ids.get(row.target)!;
    const raw = values.get(defaultKey(workspaceId, row.resourceId, group.id));
    if (!raw && !homeProfileId) continue;
    const sources = found.get(row.resourceId) ?? [];
    let choice: VariationSource["choice"] = null;
    if (raw) {
      try { choice = variationChoiceSchema.parse(JSON.parse(raw)); }
      catch { choice = []; } // Review incompatible data before generating.
    }
    sources.push({ id: group.id, name: group.name, choice });
    found.set(row.resourceId, sources);
  }
  return found;
}
