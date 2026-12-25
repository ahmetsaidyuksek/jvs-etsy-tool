import "server-only";
import {assertSeparateRule} from "../tag-hierarchy";
import {audienceFor,parseRule,policyPrefix,tagIndex} from "../tag-rules";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getBusinessScope } from "@/lib/business-scope";
import type { AuthSession } from "@/lib/auth/store";
import { platformPrisma as db } from "@/lib/db";
import { copyToCurrentShop } from "@/lib/resource-copy";
import { shopGrants, visibleResources } from "@/lib/resource-scope";
import { sectionNameSchema } from "@/lib/sections/types";
import { idsOf } from "@/lib/shop-groups";
import { OWNER_WORKSPACE_ID } from "@/lib/workspace";
import { assignments, type Access } from "./access";
import { readAssigned, withAssigned } from "./delegate";
import type { Permission } from "./permissions";

type Tx = Prisma.TransactionClient;
const kindSchema = z.enum(["Section", "ListingProfile", "LibraryMockup"]);
type Kind = z.infer<typeof kindSchema>;
const viewKey = { Section: "designs.view", ListingProfile: "profiles.use", LibraryMockup: "mockups.view" } satisfies Record<Kind, Permission>;
const identifier = z.string().min(1).max(160);
const resource = z.object({ kind: kindSchema, record: identifier });
const mutation = z.discriminatedUnion("operation", [
  resource.extend({ operation: z.literal("resources.copy") }),
  resource.extend({ operation: z.literal("resources.edit"), name: z.string().trim().min(1).max(80).regex(/^[^\p{Cc}]+$/u),
    confirm: z.literal("yes"), revision: z.string().length(64) }),
  resource.extend({ operation: z.literal("resources.share"), destination: identifier }),
]);

function allowed(keys: Permission[], kind: Kind) {
  return keys.includes("resources.use") && keys.includes(viewKey[kind]);
}

async function reauthorize(tx: Tx, session: AuthSession, scope: Access, key: Permission) {
  const [current] = await assignments(tx, session, scope.shopRecordId);
  if (!current || current.workspaceId !== scope.workspaceId || !current.keys.includes(key)) throw Error("Access changed");
  return current;
}

async function resources(tx: Tx, shop: Access, only?: { kind: Kind; record: string }) {
  const { workspaceId, shopRecordId, keys } = shop;
  const grants = await shopGrants(tx, workspaceId, shopRecordId);
  const where = (kind: Kind) => ({
    workspaceId, id: only?.record, ...visibleResources(kind, shopRecordId, grants),
  });
  const visible = (kind: Kind) => allowed(keys, kind) && (!only || kind === only.kind);
  const select = { id: true, homeShopId: true, name: true };
  const [folders, profiles, mockups] = await Promise.all([
    visible("Section") ? tx.section.findMany({ where: where("Section"), select }) : [],
    visible("ListingProfile") ? tx.listingProfile.findMany({ where: where("ListingProfile"), select }) : [],
    visible("LibraryMockup") ? tx.libraryMockup.findMany({
      where: { ...where("LibraryMockup"), status: "uploaded", ...(grants.MockupColor ? { colorId: { in: grants.MockupColor } } : {}) },
      select: { id: true, homeShopId: true, viewLabel: true, fileName: true },
    }) : [],
  ]);
  return [
    ...folders.map(f => ({ ...f, kind: "Section" as const })),
    ...profiles.map(p => ({ ...p, kind: "ListingProfile" as const })),
    ...mockups.map(m => ({ id: m.id, homeShopId: m.homeShopId, kind: "LibraryMockup" as const, name: m.viewLabel || m.fileName })),
  ].filter(item => item.homeShopId !== "");
}

type Item = Awaited<ReturnType<typeof resources>>[number];
type Audience = Awaited<ReturnType<typeof audience>>;
async function audience(tx: Tx, workspaceId: string, shops: Access[]) {
  const [groups, rows] = await Promise.all([
    tx.shopGroup.findMany({ where: { workspaceId }, select: { id: true, shopIds: true } }),
    tx.resourceGrant.findMany({ where: { workspaceId }, select: { resourceId: true, kind: true, target: true } }),
  ]);
  const index=tagIndex(groups.map(g=>({id:g.id,shopIds:idsOf(g.shopIds)})));
  const active=(await tx.authWorkspaceShop.findMany({where:{workspaceId,archivedAt:null},select:{id:true}})).map(s=>s.id);
  const controlled=new Set<string>();
  const links = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = row.kind + ":" + row.resourceId;
    const ids = links.get(key) ?? new Set<string>();
    if(row.target.startsWith(policyPrefix)&&parseRule(row.target)?.mode!=="keep")controlled.add(key);
    const targets = audienceFor(row.target,index,active);
    for (const id of targets) ids.add(id);
    links.set(key, ids);
  }
  return { links, controlled, shops: shops.filter(s => s.workspaceId === workspaceId) };
}

function preview(item: Item, data: Audience) {
  const affected = new Set(data.links.get(item.kind + ":" + item.id));
  affected.add(item.homeShopId);
  const named = data.shops.filter(s => affected.has(s.shopRecordId) && allowed(s.keys, item.kind)).map(s => s.name);
  const revision = createHash("sha256").update(JSON.stringify([
    item.kind, item.id, item.name, item.homeShopId, [...affected].sort(),
  ])).digest("hex");
  return { named, others: affected.size - named.length, revision };
}

export function resourcePanel(session: AuthSession, id: string) {
  return readAssigned(session, id, "resources.use", access => db.$transaction(async tx => {
    const shops = await assignments(tx, session);
    const selected = shops.find(s => s.workspaceId === access.workspaceId && s.shopRecordId === id);
    if (!selected?.keys.includes("resources.use")) throw Error("Shop unavailable");
    const rows = await resources(tx, selected);
    const homes = new Set((await tx.authWorkspaceShop.findMany({
      where: { workspaceId: selected.workspaceId, archivedAt: null, id: { in: [...new Set(rows.map(row => row.homeShopId))] } },
      select: { id: true },
    })).map(shop => shop.id));
    const viewers = await audience(tx, selected.workspaceId, shops);
    return rows.flatMap(item => {
      const home = item.homeShopId === id;
      const copy = !home && homes.has(item.homeShopId) && selected.keys.includes("resources.copy");
      const edit = home && selected.keys.includes("resources.edit") ? preview(item, viewers) : null;
      const granted = viewers.links.get(item.kind + ":" + item.id);
      const targets = home && !viewers.controlled.has(item.kind+":"+item.id) && selected.keys.includes("resources.share") ? viewers.shops
        .filter(s => s.shopRecordId !== id && !granted?.has(s.shopRecordId) &&
          s.keys.includes("resources.share") && allowed(s.keys, item.kind))
        .map(s => ({ id: s.shopRecordId, name: s.name })) : [];
      if (!copy && !edit && !targets.length) return [];
      return [{ id: item.id, kind: item.kind, name: item.name, copy, edit, targets }];
    });
  }, { timeout: 15000 }));
}

export async function changeResource(session: AuthSession, id: string, form: FormData) {
  const op = mutation.parse(Object.fromEntries(form.entries()));
  const { kind, record } = op;
  return withAssigned(session, id, op.operation, async access => {
    const { delegated } = await getBusinessScope();
    if (!delegated || !allowed(access.keys, kind)) throw Error("Resource unavailable");
    const { workspaceId } = access;
    await delegated.recheck();
    if (op.operation === "resources.copy") {
      const visible = await db.$transaction(async tx => {
        const selected = await reauthorize(tx, session, access, op.operation);
        const [item] = await resources(tx, selected, op);
        if (!item || item.homeShopId === id) return false;
        return !!await tx.authWorkspaceShop.findFirst({ where: { id: item.homeShopId, workspaceId, archivedAt: null }, select: { id: true } });
      });
      if (!visible) throw Error("Copy source unavailable");
      await delegated.recheck();
      return copyToCurrentShop(kind, record);
    }
    return db.$transaction(async tx => {
      const selected = await reauthorize(tx, session, access, op.operation);
      const [item] = await resources(tx, selected, op);
      if (!item || item.homeShopId !== id) throw Error("Resource is not owned by this shop");
      const viewers = await audience(tx, workspaceId, await assignments(tx, session));
      if (op.operation === "resources.share") {
        if(viewers.controlled.has(kind+":"+record))throw Error("Managed by tags");
        await assertSeparateRule(tx,workspaceId,kind,record);
        const destination = viewers.shops.find(s => s.shopRecordId === op.destination);
        if (!destination || op.destination === id || !destination.keys.includes("resources.share") ||
          !allowed(destination.keys, kind) || viewers.links.get(kind + ":" + record)?.has(op.destination)) throw Error("Invalid destination");
        await tx.resourceGrant.create({ data: { workspaceId, kind, resourceId: record, target: "shop:" + op.destination } });
        await tx.teamEvent.create({ data: { workspaceId, actorId: session.accountId, action: op.operation,
          shopRecordId: op.destination, target: kind + ":" + record } });
      } else {
        if (preview(item, viewers).revision !== op.revision) throw Error("Resource sharing changed");
        const where = { workspaceId, id: record, homeShopId: id };
        if (kind === "Section") await tx.section.update({ where, data: { name: sectionNameSchema.parse(op.name) } });
        if (kind === "ListingProfile") await tx.listingProfile.update({ where, data: { name: op.name } });
        if (kind === "LibraryMockup") await tx.libraryMockup.update({ where, data: { viewLabel: op.name } });
      }
      return "saved";
    }, { timeout: 15000 });
  });
}

export const safeSettings = {
  shipping: "default_shipping_profile_id", returns: "default_return_policy_id",
  readiness: "default_readiness_state_id", partners: "default_production_partner_ids",
} as const;
export type SettingName = keyof typeof safeSettings;
const keySchema = z.enum(["shipping", "returns", "readiness", "partners"]);
const fieldRights = {
  shipping: "settings.shipping", returns: "settings.returns",
  readiness: "settings.readiness", partners: "settings.partners",
} as const satisfies Record<SettingName, Permission>;
const numericId = z.string().regex(/^[1-9][0-9]{0,19}$/);

// Only the selected shop's previously imported Etsy records can supply IDs.
// Never consult another shop's profile templates, credentials or remote API.
async function shopChoices(tx: Tx, workspaceId: string, shopRecordId: string, fields: SettingName[]) {
  const rows = await tx.listing.findMany({
    where: { workspaceId, shopRecordId, origin: "imported", etsyListingId: { not: null } },
    select: {
      shippingProfileId: fields.includes("shipping"), returnPolicyId: fields.includes("returns"),
      readinessStateId: fields.includes("readiness"), productionPartnerIds: fields.includes("partners"),
    },
  });
  const result = { shipping: new Set<string>(), returns: new Set<string>(), readiness: new Set<string>(), partners: new Set<string>() };
  for (const row of rows) {
    if (row.shippingProfileId) result.shipping.add(row.shippingProfileId);
    if (row.returnPolicyId) result.returns.add(row.returnPolicyId);
    if (row.readinessStateId) result.readiness.add(row.readinessStateId);
    if (row.productionPartnerIds) {
      for (const partner of partnersOf(row.productionPartnerIds)) result.partners.add(partner);
    }
  }
  return result;
}

function partnersOf(text: string): string[] {
  try {
    const parsed = z.array(numericId).max(20).safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : [];
  } catch { return []; }
}

async function settingsStore(tx: Tx, session: AuthSession, access: Access, field?: SettingName) {
  const selected = await reauthorize(tx, session, access, field ? fieldRights[field] : "settings.edit");
  const { workspaceId, shopRecordId } = selected;
  if (!selected.keys.includes("settings.edit") || !selected.keys.includes("settings.view")) throw Error("Missing settings permission");
  const shop = await tx.authWorkspaceShop.findFirstOrThrow({ where: { workspaceId, id: shopRecordId, archivedAt: null }, select: { source: true } });
  const legacy = workspaceId === OWNER_WORKSPACE_ID && shop.source === "legacy";
  if (!legacy && shop.source !== "managed") throw Error("Unknown shop");
  return { legacy, workspaceId, shopRecordId, fields: keySchema.options.filter(field => selected.keys.includes(fieldRights[field])) };
}

export function assignedDefaults(session: AuthSession, id: string) {
  return readAssigned(session, id, "settings.edit", access => db.$transaction(async tx => {
    const { legacy, workspaceId, shopRecordId, fields } = await settingsStore(tx, session, access);
    if (!fields.length) return [];
    const choices = await shopChoices(tx, workspaceId, shopRecordId, fields);
    const key = { in: fields.map(field => safeSettings[field]) }, select = { key: true, value: true };
    const rows = legacy ? await tx.setting.findMany({ where: { workspaceId, key }, select }) :
      await tx.authWorkspaceShopSetting.findMany({ where: { workspaceId, shopRecordId, key }, select });
    return fields.map(field => {
      const raw = rows.find(row => row.key === safeSettings[field])?.value;
      const value = field === "partners" && raw ? partnersOf(raw).join(", ") :
        raw && numericId.safeParse(raw).success ? raw : "";
      return { field, value, options: [...choices[field]].filter(v => numericId.safeParse(v).success).sort() };
    });
  }));
}

export async function changeDefault(session: AuthSession, id: string, form: FormData) {
  const field = keySchema.parse(form.get("field"));
  return withAssigned(session, id, fieldRights[field], async access => {
    const key = safeSettings[field];
    const input = z.string().trim().max(500).parse(form.get("value"));
    const ids = input ? input.split(",").map(s => numericId.parse(s.trim())) : [];
    if (ids.length > (field === "partners" ? 20 : 1) || new Set(ids).size !== ids.length) throw Error("Invalid setting");
    const value = field === "partners" ? JSON.stringify(ids) : ids[0] ?? null;
    const { delegated } = await getBusinessScope();
    if (!delegated) throw Error("Missing team access");
    await delegated.recheck();
    await db.$transaction(async tx => {
      const { legacy, workspaceId, shopRecordId } = await settingsStore(tx, session, access, field);
      if (ids.length) {
        const choices = await shopChoices(tx, workspaceId, shopRecordId, [field]);
        if (ids.some(candidate => !choices[field].has(candidate))) throw Error("Unknown ID for assigned shop");
      }
      if (legacy) {
        if (value === null) await tx.setting.deleteMany({ where: { workspaceId, key } });
        else await tx.setting.upsert({ where: { key, workspaceId }, create: { workspaceId, key, value }, update: { value } });
      } else {
        const where = { workspaceId, shopRecordId, key };
        if (value === null) await tx.authWorkspaceShopSetting.deleteMany({ where });
        else await tx.authWorkspaceShopSetting.upsert({ where: { workspaceId_shopRecordId_key: where }, create: { ...where, value }, update: { value } });
      }
    });
    return "saved";
  });
}
