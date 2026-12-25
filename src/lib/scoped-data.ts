import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { getBusinessScope, type BusinessScope } from "./business-scope";
import { groupVariationSources } from "./profiles/group-variations";
import type { VariationSource } from "./profiles/shop-variations";
import { applyShopProfileConfig } from "./profiles/shop-config";
import { OWNER_WORKSPACE_ID } from "./workspace";

const resourceRoots = new Set(["Section","ListingProfile","LibraryMockup"]);
const shops = new Set(["Listing","ListingImage","ListingVariation","ListingTranslation","SaleOrder","SaleItem","AdsSpend","GeneratedMockup","SyncRun","ShopProfileConfig","ShopSection"]);
const mixed = new Set(["TrashEntry","Notification","ActivityLog"]);
const writes = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany", "updateManyAndReturn", "upsert", "delete", "deleteMany"]);
// Prisma query extensions do not automatically run on nested writes or relation includes.
const relations: Record<string, Record<string, [string, boolean]>> = {
  Listing: {"profile":["ListingProfile",false],"section":["Section",false],"skuRef":["Sku",false],"images":["ListingImage",true],"variations":["ListingVariation",true],"translations":["ListingTranslation",true]},
  ListingImage: {"listing":["Listing",false]},
  ListingVariation: {"listing":["Listing",false]},
  ListingProfile: {"listings":["Listing",true],"media":["ProfileMedia",true],"blankMockups":["BlankMockup",true],"mockupLinks":["ProfileMockupLink",true],"generatedMockups":["GeneratedMockup",true],"translations":["ProfileTranslation",true]},
  ProfileMedia: {"profile":["ListingProfile",false]},
  BlankMockup: {"profile":["ListingProfile",false]},
  MockupColor: {"mockups":["LibraryMockup",true],"models":["CatalogModelColor",true]},
  LibraryMockup: {"color":["MockupColor",false],"links":["ProfileMockupLink",true]},
  ProfileMockupLink: {"profile":["ListingProfile",false],"libraryMockup":["LibraryMockup",false]},
  Section: {"skus":["Sku",true],"listings":["Listing",true]},
  Sku: {"section":["Section",false],"designs":["SkuDesign",true],"files":["SkuFile",true],"generatedMockups":["GeneratedMockup",true],"listings":["Listing",true]},
  SkuDesign: {"sku":["Sku",false],"files":["SkuFile",true]},
  SkuFile: {"sku":["Sku",false],"design":["SkuDesign",false]},
  GeneratedMockup: {"sku":["Sku",false],"profile":["ListingProfile",false]},
  ProfileTranslation: {"profile":["ListingProfile",false]},
  ListingTranslation: {"listing":["Listing",false]},
  CatalogModelColor: {"model":["CatalogModel",false],"color":["MockupColor",false]},
  CatalogCategory: {"brands":["CatalogBrand",true],"subcategories":["CatalogSubcategory",true]},
  CatalogSubcategory: {"category":["CatalogCategory",false],"models":["CatalogModel",true],"brands":["CatalogSubcategoryBrand",true]},
  CatalogBrandIdentity: {"brands":["CatalogBrand",true]},
  CatalogBrand: {"category":["CatalogCategory",false],"identity":["CatalogBrandIdentity",false],"models":["CatalogModel",true],"subcategories":["CatalogSubcategoryBrand",true]},
  CatalogSubcategoryBrand: {"subcategory":["CatalogSubcategory",false],"brand":["CatalogBrand",false]},
  CatalogModel: {"subcategory":["CatalogSubcategory",false],"brand":["CatalogBrand",false],"supplierLinks":["CatalogModelSupplier",true],"colors":["CatalogModelColor",true],"media":["ModelMedia",true]},
  DesignSpec: {"prompts":["DesignPrompt",true]},
  DesignPrompt: {"spec":["DesignSpec",false],"images":["StudioImage",true]},
  StudioImage: {"prompt":["DesignPrompt",false]},
  ModelMedia: {"model":["CatalogModel",false]},
  SaleOrder: {"items":["SaleItem",true]},
  SaleItem: {"order":["SaleOrder",false]},
  CatalogSupplier: {"models":["CatalogModelSupplier",true]},
  CatalogModelSupplier: {"model":["CatalogModel",false],"supplier":["CatalogSupplier",false]},
};
type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
function each(value: unknown, fn: (row: Obj) => void) {
  for (const row of Array.isArray(value) ? value : [value]) if (object(row)) fn(row);
}

function scopeFilter(model: string, scope: BusinessScope, write: boolean): Obj {
  const { workspaceId, shopRecordId, accountId } = scope;
  if(shopRecordId && scope.grants && !write){
    const {CatalogModel:models,MockupColor:colors,CatalogSupplier:suppliers}=scope.grants;
    if(model==="CatalogModel"&&models)return {workspaceId,id:{in:models}};
    if(model==="ModelMedia"&&models)return {workspaceId,modelId:{in:models}};
    if(model==="CatalogSupplier"&&suppliers)return {workspaceId,id:{in:suppliers}};
    if(model==="MockupColor"&&colors)return {workspaceId,id:{in:colors}};
    if(model==="CatalogModelColor")return {workspaceId,...(models?{modelId:{in:models}}:{}),...(colors?{colorId:{in:colors}}:{})};
    if(model==="CatalogModelSupplier")return {workspaceId,...(models?{modelId:{in:models}}:{}),...(suppliers?{supplierId:{in:suppliers}}:{})};
  }
  if (shopRecordId && (resourceRoots.has(model) || ["Sku","SkuFile","SkuDesign","ProfileMedia","BlankMockup","ProfileTranslation","ProfileMockupLink"].includes(model))) {
    const allowed = (key:"Section"|"ListingProfile"|"LibraryMockup",readonly=write) => {
      const ids=scope.grants?.[key];
      return !readonly && ids?.length ? {OR:[{homeShopId:shopRecordId},{id:{in:ids}}]} : {homeShopId:shopRecordId};
    };
    const colors=scope.grants?.MockupColor;
    const mockups={...allowed("LibraryMockup",false),...(colors?{colorId:{in:colors}}:{})};
    if(model==="LibraryMockup"&&!write)return {workspaceId,...mockups};
    if(model==="Section"||model==="ListingProfile"||model==="LibraryMockup") return {workspaceId,...allowed(model)};
    if(model==="Sku") return {workspaceId,section:allowed("Section")};
    if(model==="SkuFile"||model==="SkuDesign") return {workspaceId,sku:{section:allowed("Section")}};
    return {workspaceId,profile:allowed("ListingProfile"),...(model==="ProfileMockupLink"?{libraryMockup:mockups}:{})};
  }
  if (shops.has(model)) {
    if (!shopRecordId && write) throw new Error("Select an active shop before making changes.");
    return { workspaceId, shopRecordId: shopRecordId ?? { in: scope.allShops ? scope.activeIds : [] } };
  }
  if (mixed.has(model)) {
    if (scope.system) return { workspaceId, shopRecordId: shopRecordId ?? "", ...(model === "Notification" ? { accountId } : {}) };
    const ids = shopRecordId ? [shopRecordId] : scope.allShops && !write ? scope.activeIds : [];
    return { workspaceId, shopRecordId: { in: ["", ...ids] }, ...(model === "Notification" ? { accountId } : {}) };
  }
  return { workspaceId };
}

function filterRelations(model: string, where: Obj, scope: BusinessScope) {
  for (const logical of ["AND", "OR", "NOT"]) each(where[logical], row => filterRelations(model, row, scope));
  for (const [key, [child, list]] of Object.entries(relations[model] ?? {})) {
    const clause = where[key];
    if (!object(clause)) continue;
    if (list) {
      for (const op of ["some", "none", "every"]) {
        const part = clause[op];
        if (!object(part)) continue;
        filterRelations(child, part, scope);
        const allowed = scopeFilter(child, scope, false);
        clause[op] = op === "every" ? { OR: [{ NOT: allowed }, part] } : { AND: [allowed, part] };
      }
    } else {
      filterRelations(child, clause, scope);
    }
  }
}

function selections(model: string, args: Obj, scope: BusinessScope) {
  if(object(args.select)&&model==="ListingProfile"&&scope.shopRecordId)args.select.homeShopId=true;
  if (object(args.select) && (model === "Section" || model === "ListingProfile")) args.select.id = true;
  for (const part of [args.select, args.include]) {
    if (!object(part)) continue;
    const edges = relations[model] ?? {};
    if (part._count === true) {
      part._count = { select: Object.fromEntries(Object.entries(edges).filter(([, edge]) => edge[1]).map(([k]) => [k, true])) };
    }
    const counts = object(part._count) && object(part._count.select) ? part._count.select : null;
    for (const [key, [child, list]] of Object.entries(edges)) {
      for (const target of [part, counts]) {
        if (!target?.[key]) continue;
        if (target[key] === true) target[key] = {};
        const detail = target[key];
        if (!object(detail)) continue;
        if (list) {
          const where = object(detail.where) ? detail.where : {};
          filterRelations(child, where, scope);
          detail.where = { AND:[where, scopeFilter(child,scope,false)] };
        }
        selections(child, detail, scope);
      }
    }
  }
}

function writeFields(model: string, row: Obj, scope: BusinessScope, create: boolean) {
  const { workspaceId, shopRecordId, accountId } = scope;
  const owner: Obj = { workspaceId };
  if(resourceRoots.has(model)){
    if(create) owner.homeShopId=shopRecordId??"";
    else delete row.homeShopId;
  }
  if (shops.has(model)) {
    if (!shopRecordId) throw new Error("An active shop is required");
    owner.shopRecordId = shopRecordId;
  }
  if (mixed.has(model)) owner.shopRecordId = shopRecordId ?? "";
  if (model === "Notification") owner.accountId = accountId;
  if (model === "ListingProfile" && scope.shop?.source !== "legacy") {
    // Etsy IDs from a managed store may never replace the legacy shop's policy IDs.
    for (const field of ["shippingProfileId", "returnPolicyId", "readinessStateId", "productionPartnerIds"]) delete row[field];
  }
  for (const [key, value] of Object.entries(owner)) {
    // Snapshots and copy forms may contain old ownership columns. Never accept a reassignment.
    if (row[key] !== undefined && row[key] !== value) throw new Error("Ownership mismatch");
    if (create) row[key] = value;
    else delete row[key];
  }
  for (const [key, [child]] of Object.entries(relations[model] ?? {})) {
    const nested = row[key];
    if (!object(nested)) continue;
    for (const [op, value] of Object.entries(nested)) {
      if (op === "create") each(value, data => writeFields(child, data, scope, true));
      else if (op === "createMany" && object(value)) each(value.data, data => writeFields(child, data, scope, true));
      else if (op === "deleteMany") each(value, where => Object.assign(where, scopeFilter(child, scope, true)));
      else throw new Error("Unsupported nested ownership change");
    }
  }
}

function settingKey(key: string, s: BusinessScope) {
  const prefix = s.workspaceId === OWNER_WORKSPACE_ID ? "" : "ws:" + s.workspaceId + ":";
  const shopKey = /^(sales_synced_at|notify_receipts_since|notify_receipts_checked_at)$/.test(key);
  if (shopKey && s.shop?.source === "managed") return prefix + "store:" + s.shop.id + ":" + key;
  return prefix + key;
}

function mapSetting(row: Obj, s: BusinessScope) {
  if (typeof row.key === "string") row.key = settingKey(row.key, s);
  else if (object(row.key) && Array.isArray(row.key.in)) row.key.in = row.key.in.map(k => settingKey(k, s));
}

function queryArgs(model: string, operation: string, args: Obj, scope: BusinessScope) {
  const where = object(args.where) ? args.where : {};
  const create = operation.startsWith("create");
  const write = writes.has(operation);
  if (model === "GoogleConnection") {
    const id = scope.workspaceId === OWNER_WORKSPACE_ID ? "default" : "workspace:" + scope.workspaceId;
    where.id = id;
    each(args.create, r => { r.id = id; });
    if (create) each(args.data, r => { r.id = id; });
  }
  if (model === "Setting") {
    mapSetting(where, scope);
    each(args.create, r => mapSetting(r, scope));
    if (create) each(args.data, r => mapSetting(r, scope));
  }
  if (!create) {
    filterRelations(model, where, scope);
    const scoped = scopeFilter(model, scope, write);
    // Keep unique keys at the top level (findUnique / update) and intersect
    // filters instead of replacing the caller's id, OR or relation clauses.
    args.where = { ...where, AND:[...(where.AND ? [where.AND].flat() : []),scoped] };
  }
  if (write) {
    each(args.data, data => writeFields(model, data, scope, create));
    each(args.create, data => writeFields(model, data, scope, true));
    each(args.update, data => writeFields(model, data, scope, false));
  }
  selections(model, args, scope);
}

type Profiles = { groups: Map<string, VariationSource[]>; overrides: Map<string, string>; shopDefaults: Record<string, string | null> | null };
type Sections = Map<string, { etsySectionId: string; origin: string; etsyCreatedAt: Date | null }>;
const profileCache = new WeakMap<BusinessScope, Promise<Profiles>>();
const sectionCache = new WeakMap<BusinessScope, Promise<Sections>>();
export function invalidateShopData(scope: BusinessScope) {
  profileCache.delete(scope);
  sectionCache.delete(scope);
}

function project(model: string, result: unknown, s: BusinessScope, profiles?: Profiles, sections?: Sections) {
  each(result, row => {
    if (model === "Setting" && typeof row.key === "string" && s.workspaceId !== OWNER_WORKSPACE_ID) {
      const prefix = "ws:" + s.workspaceId + ":";
      if (row.key.startsWith(prefix)) row.key = row.key.slice(prefix.length);
    }
    if (model === "ListingProfile" && profiles) {
      if(s.shop?.source==="legacy" && row.homeShopId && row.homeShopId!==s.shopRecordId){
        const cleared={shippingProfileId:null,returnPolicyId:null,readinessStateId:null,productionPartnerIds:"[]"};
        for(const [key,value] of Object.entries(cleared))if(key in row)row[key]=value;
      }
      if (profiles.shopDefaults) {
        for (const [key, value] of Object.entries(profiles.shopDefaults)) if (key in row) row[key] = value;
      }
      const patch = profiles.overrides.get(String(row.id));
      const groups = profiles.groups.get(String(row.id));
      if (patch || groups) Object.assign(row, applyShopProfileConfig(row, patch ?? "{}", groups));
    }
    if (model === "Section" && s.shop?.source !== "legacy") {
      const link = sections?.get(String(row.id));
      if ("etsySectionId" in row) row.etsySectionId = link?.etsySectionId ?? null;
      if ("origin" in row) row.origin = link?.origin ?? "app";
      if ("etsyCreatedAt" in row) row.etsyCreatedAt = link?.etsyCreatedAt ?? null;
    }
    for (const [key, [child]] of Object.entries(relations[model] ?? {})) {
      if (row[key]) project(child, row[key], s, profiles, sections);
    }
  });
}

export function scopedClient(db: PrismaClient, template = false): PrismaClient {
  return db.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          // Identity and membership services perform explicit session checks with these delegates.
          if (model.startsWith("Auth")) return query(args);
          const scope = await getBusinessScope();
          if (model === "EtsyConnection") {
            if (scope.workspaceId !== OWNER_WORKSPACE_ID) throw new Error("Legacy connection unavailable");
            return query(args);
          }
          const input = args as Obj;
          queryArgs(model, operation, input, scope);
          const target = scope.shopRecordId && { workspaceId: scope.workspaceId, shopRecordId: scope.shopRecordId };
          const read = operation.startsWith("find");
          // An existence check must not open a second connection to load overrides
          // inside a write transaction. Only project fields that were requested.
          const select = object(input.select) ? input.select : null;
          const idOnly = select && Object.keys(select).every(key => key === "id" || key==="homeShopId");
          const picks = read && !idOnly ? JSON.stringify([input.include, input.select]) : "";
          let profiles: Profiles | undefined, sections: Sections | undefined;
          if (target && read && !idOnly && !template && (model === "ListingProfile" || picks.includes('"profile"'))) {
            if (!profileCache.has(scope)) profileCache.set(scope, Promise.all([
              groupVariationSources(db, target.workspaceId, target.shopRecordId),
              db.shopProfileConfig.findMany({ where: target, select: { profileId: true, overrides: true } }),
              scope.shop?.source === "managed" ? db.authWorkspaceShopSetting.findMany({
                where: { ...target, key: { in: [
                  "default_shipping_profile_id", "default_return_policy_id", "default_readiness_state_id", "default_production_partner_ids",
                ] } }, select: { key: true, value: true },
              }) : null,
            ]).then(([groups, rows, defaults]) => {
              const mapped = new Map(defaults?.map(r => [r.key, r.value]));
              return {
                groups,
                overrides: new Map(rows.map(r => [r.profileId, r.overrides])),
                shopDefaults: defaults ? {
                  shippingProfileId: mapped.get("default_shipping_profile_id") ?? null,
                  returnPolicyId: mapped.get("default_return_policy_id") ?? null,
                  readinessStateId: mapped.get("default_readiness_state_id") ?? null,
                  productionPartnerIds: mapped.get("default_production_partner_ids") ?? "[]",
                } : null,
              };
            }));
            profiles = await profileCache.get(scope);
          }
          if (target && read && !idOnly && scope.shop?.source === "managed" && (model === "Section" || picks.includes('"section"'))) {
            if (!sectionCache.has(scope)) sectionCache.set(scope, db.shopSection.findMany({ where: target })
              .then(rows => new Map(rows.map(r => [r.sectionId, r]))));
            sections = await sectionCache.get(scope);
          }
          const result = await query(args);
          if (writes.has(operation) && (model === "ShopSection" || model === "ShopProfileConfig")) invalidateShopData(scope);
          project(model, result, scope, profiles, sections);
          return result;
        },
      },
    },
  }) as unknown as PrismaClient;
}
