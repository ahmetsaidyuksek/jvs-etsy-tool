import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { AuthSession } from "./auth/store";
import { platformPrisma } from "./db";
import { authorizeShopSession } from "./etsy/shop-registry";
import { hasDraftDependency, libraryRows } from "./resource-library";
import { idsOf } from "./shop-groups";
import {policyPrefix,parseRule,references,tagIndex,audienceFor} from "./tag-rules";

type GroupData = { id: string; name: string; shopIds: string };
type Grant = { kind: string; resourceId: string; target?:string };

export async function tagReferences(tx:Prisma.TransactionClient,workspaceId:string,id:string){
  const grants=await tx.resourceGrant.findMany({where:{workspaceId,OR:[{target:"group:"+id},{target:{startsWith:policyPrefix}}]},
    select:{kind:true,resourceId:true,target:true}});
  return grants.filter(row=>references(row,id));
}

export function groupRevision(group: GroupData, grants: Grant[]) {
  return createHash("sha256")
    .update(JSON.stringify([group.id, group.name, group.shopIds, grants.map(g => [g.kind, g.resourceId,g.target?.startsWith(policyPrefix)?g.target:""]).sort()]))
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
    const grants=await tagReferences(tx,workspaceId,group.id);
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
    const affectedGrants=grants.filter(g=>g.target.startsWith("group:") || parseRule(g.target)?.tags.includes(group.id));
    if (affectedGrants.length && (added.length || removed.length) && !change.acknowledge) return "confirm";
    if (removed.length && affectedGrants.length) {
      const [others, groups, resources] = await Promise.all([
        tx.resourceGrant.findMany({ where: { workspaceId, target: { not: "group:" + group.id } } }),
        tx.shopGroup.findMany({ where: { workspaceId }, select: { id: true, shopIds: true } }),
        libraryRows(tx, workspaceId),
      ]);
      const before=tagIndex(groups.map(g=>({id:g.id,shopIds:idsOf(g.shopIds)})));
      const after=tagIndex(groups.map(g=>({id:g.id,shopIds:g.id===group.id?[...requested]:idsOf(g.shopIds)})));
      for (const grant of affectedGrants) {
        if(change.preserve && grant.target.startsWith("group:"))continue;
        const item = resources.find(r => r.kind === grant.kind && r.id === grant.resourceId);
        const retained = new Set(others
          .filter(r => grant.kind === r.kind && grant.resourceId === r.resourceId)
          .flatMap(r => audienceFor(r.target,after,removed)));
        const affected = audienceFor(grant.target,before,removed).filter(id => id !== item?.home && !retained.has(id));
        if (affected.length && await hasDraftDependency(tx, workspaceId, grant.kind, grant.resourceId, affected)) return "drafts";
      }
    }
    if (removed.length && grants.length && change.preserve) {
      const removedCount = await tx.authWorkspaceShop.count({ where: { workspaceId, id: { in: removed } } });
      if (removedCount !== removed.length) return "invalid";
      await preserveGrants(tx, workspaceId, removed, grants.filter(g=>g.target.startsWith("group:")).map(({kind,resourceId})=>({kind,resourceId})));
    }
    await tx.shopGroup.update({
      where: { id: group.id, workspaceId },
      data: { name, shopIds: JSON.stringify([...requested]) },
    });
    return { id: group.id };
  });
}
