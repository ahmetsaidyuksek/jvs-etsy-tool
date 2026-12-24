import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { AuthSession } from "./auth/store";
import { platformPrisma } from "./db";
import { authorizeShopSession } from "./etsy/shop-registry";
import { hasDraftDependency, libraryRows } from "./resource-library";
import { idsOf } from "./shop-groups";

type GroupData = { id: string; name: string; shopIds: string };
type Grant = { kind: string; resourceId: string };

export function groupRevision(group: GroupData, grants: Grant[]) {
  return createHash("sha256")
    .update(JSON.stringify([group.id, group.name, group.shopIds, grants.map(g => [g.kind, g.resourceId]).sort()]))
    .digest("hex");
}

export type ShopGroupChange = {
  operation: "create" | "update" | "delete";
  name: string;
  id: string;
  version: string;
  shops: string[];
  acknowledge: boolean;
  preserve: boolean;
};

type EditResult = "invalid" | "stale" | "linked" | "confirm" | "drafts" | { id: string };
type Principal = Pick<AuthSession, "accountId" | "workspaceId" | "tokenHash" | "version">;

async function preserveGrants(tx: Prisma.TransactionClient, workspaceId: string, removed: string[], grants: Grant[]) {
  for (const shop of removed) {
    const target = "shop:" + shop;
    const rows = await tx.resourceGrant.findMany({ where: { workspaceId, target }, select: { kind: true, resourceId: true } });
    const known = new Set(rows.map(r => r.kind + ":" + r.resourceId));
    const data = grants.filter(g => !known.has(g.kind + ":" + g.resourceId)).map(g => ({ ...g, workspaceId, target }));
    if (data.length) await tx.resourceGrant.createMany({ data });
  }
}

export async function editShopGroup(session: Principal, change: ShopGroupChange): Promise<EditResult> {
  const { workspaceId } = session;
  const name = change.name.trim().normalize("NFC");
  if (!name || name.length > 64 || /\p{Cc}/u.test(name)) return "invalid";
  return platformPrisma.$transaction(async tx => {
    await authorizeShopSession(tx, session);
    if (change.operation === "create") {
      if (change.shops.length) return "invalid";
      const group = await tx.shopGroup.create({ data: { workspaceId, name, shopIds: "[]" } });
      return { id: group.id };
    }
    const group = await tx.shopGroup.findFirst({ where: { workspaceId, id: change.id } });
    if (!group) return "invalid";
    const grants = await tx.resourceGrant.findMany({
      where: { workspaceId, target: "group:" + group.id }, select: { kind: true, resourceId: true },
    });
    if (change.version !== groupRevision(group, grants)) return "stale";
    if (change.operation === "delete") {
      if (grants.length) return "linked";
      if (!change.acknowledge) return "confirm";
      await tx.shopGroup.delete({ where: { id: group.id, workspaceId } });
      return { id: "" };
    }
    if (change.operation !== "update") return "invalid";
    const current = new Set(idsOf(group.shopIds));
    const requested = new Set(change.shops);
    const removed = [...current].filter(id => !requested.has(id));
    const added = [...requested].filter(id => !current.has(id));
    const addedCount = await tx.authWorkspaceShop.count({ where: { workspaceId, id: { in: added }, archivedAt: null } });
    if (addedCount !== added.length) return "invalid";
    if (grants.length && (added.length || removed.length) && !change.acknowledge) return "confirm";
    if (removed.length && grants.length && !change.preserve) {
      const [others, groups, resources] = await Promise.all([
        tx.resourceGrant.findMany({ where: { workspaceId, target: { not: "group:" + group.id } } }),
        tx.shopGroup.findMany({ where: { workspaceId }, select: { id: true, shopIds: true } }),
        libraryRows(tx, workspaceId),
      ]);
      const targets = new Map(groups.map(g => ["group:" + g.id, idsOf(g.shopIds)]));
      for (const grant of grants) {
        const item = resources.find(r => r.kind === grant.kind && r.id === grant.resourceId);
        const retained = new Set(others
          .filter(r => grant.kind === r.kind && grant.resourceId === r.resourceId)
          .flatMap(r => r.target.startsWith("shop:") ? [r.target.slice(5)] : targets.get(r.target) ?? []));
        const affected = removed.filter(id => id !== item?.home && !retained.has(id));
        if (affected.length && await hasDraftDependency(tx, workspaceId, grant.kind, grant.resourceId, affected)) return "drafts";
      }
    }
    if (removed.length && grants.length && change.preserve) {
      const removedCount = await tx.authWorkspaceShop.count({ where: { workspaceId, id: { in: removed } } });
      if (removedCount !== removed.length) return "invalid";
      await preserveGrants(tx, workspaceId, removed, grants);
    }
    await tx.shopGroup.update({
      where: { id: group.id, workspaceId },
      data: { name, shopIds: JSON.stringify([...requested]) },
    });
    return { id: group.id };
  });
}
