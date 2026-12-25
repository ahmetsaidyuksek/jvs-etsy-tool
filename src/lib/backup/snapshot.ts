import "server-only";
import { parseRule, fileKinds } from "../tag-rules";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Prisma } from "@/generated/prisma/client";
import { getBusinessScope } from "@/lib/business-scope";
import { platformPrisma } from "@/lib/db";
import { CONNECTION_ID, isShopId } from "@/lib/etsy/workspace-shop";
import { OWNER_WORKSPACE_ID, WORKSPACE_ETSY_SHOP_KEY } from "@/lib/workspace";
import { buildBackup, type BackupFile, type BackupTable, type SellerScope } from "./format";
import { OWNER_KEYS, SELLER_FIELDS, SELLER_TABLES, SHOP_KEYS, type SellerTable } from "./policy";

type Tx = Prisma.TransactionClient;
type Row = Record<string, unknown>;
type Delegate = {
  findMany(args: unknown): Promise<Row[]>;
  count(args: unknown): Promise<number>;
  createMany(args: { data: Row[] }): Promise<{ count: number }>;
};
type RuntimeModels = Record<string, { fields: { name: string; kind: string; type: string }[] }>;

function settingKeys(scope: SellerScope) {
  const prefix = scope.workspaceId === OWNER_WORKSPACE_ID ? "" : `ws:${scope.workspaceId}:`;
  const keys = OWNER_KEYS.map(key => prefix + key);
  for (const shop of scope.shops) {
    if (shop.source === "managed") {
      for (const key of ["sales_synced_at", "notify_receipts_since", "notify_receipts_checked_at"]) {
        keys.push(`${prefix}store:${shop.id}:${key}`);
      }
    }
  }
  return keys;
}

export function sellerTable(tx: Tx, name: SellerTable, scope: SellerScope) {
  const key = name.charAt(0).toLowerCase() + name.slice(1);
  const delegate = (tx as unknown as Record<string, Delegate>)[key];
  const models = (platformPrisma as unknown as { _runtimeDataModel: { models: RuntimeModels } })._runtimeDataModel.models;
  const columns = models[name].fields.filter(f => f.kind === "scalar" || f.kind === "enum");
  const reviewed: readonly string[] = SELLER_FIELDS[name];
  // In particular, never keep reading a whole legacy table after ownership columns arrive.
  if (!delegate || columns.length !== reviewed.length || columns.some(f => !reviewed.includes(f.name))) {
    throw new Error(`Backup policy needs review for ${name}`);
  }
  const fields = columns.map(f => ({ name: f.name, type: f.kind === "enum" ? "String" : f.type }));
  const select = Object.fromEntries(reviewed.map(field => [field, true]));
  if (!reviewed.includes("workspaceId")) throw new Error("Missing workspace filter");
  const where = {
    workspaceId: scope.workspaceId,
    ...(name === "Setting" ? { key: { in: settingKeys(scope) } } : {}),
    ...(name === "AuthWorkspaceShopSetting" ? { key: { in: [...SHOP_KEYS] } } : {}),
  };
  return { delegate, fields, where, select };
}

export async function appliedMigrations(): Promise<string[]> {
  try {
    const rows = await platformPrisma.$queryRaw<{ name: string }[]>`select name from _app_migrations order by name`;
    return rows.map((r) => String(r.name));
  } catch (error) {
    if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview") throw error;
    // Yerel (prisma migrate) kurulumda tablo olmayabilir: migration klasor adlarina dus.
  }
  try {
    const entries = await readdir(join(process.cwd(), "prisma", "migrations"), { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

export async function workspaceScope(tx: Tx, workspaceId: string): Promise<SellerScope> {
  const workspace = await tx.authWorkspace.findUniqueOrThrow({
    where: { id: workspaceId }, select: { id: true, createdAt: true },
  });
  const shops = await tx.authWorkspaceShop.findMany({
    where: { workspaceId: workspace.id }, orderBy: { id: "asc" },
    select: { id: true, etsyShopId: true, source: true }, // include archived history
  });
  const owner = workspaceId === OWNER_WORKSPACE_ID;
  const binding = owner ? await tx.setting.findFirst({
    where: { workspaceId, key: WORKSPACE_ETSY_SHOP_KEY }, select: { value: true },
  }) : null;
  const bound = binding?.value ?? null;
  if (binding && !isShopId(bound)) throw new Error("Invalid legacy shop binding");
  const connection = owner ? await tx.etsyConnection.findUnique({
    where: { id: CONNECTION_ID }, select: { shopId: true },
  }) : null;
  const legacyShopId = bound ?? connection?.shopId ?? null;
  const legacy = shops.filter(s => s.source === "legacy");
  if ((connection?.shopId && connection.shopId !== legacyShopId) ||
      shops.some(s => !isShopId(s.etsyShopId) || !["legacy", "managed"].includes(s.source)) ||
      legacy.length !== (legacyShopId ? 1 : 0) || legacy.some(s => s.etsyShopId !== legacyShopId)) {
    throw new Error("Ambiguous legacy shop binding");
  }
  const environment = process.env.VERCEL_ENV ?? "development";
  if (environment !== "production" && environment !== "preview" && environment !== "development") {
    throw new Error("Invalid backup environment");
  }
  return { environment, workspaceId: workspace.id, workspaceCreatedAt: workspace.createdAt.toISOString(), legacyShopId, shops };
}

export function checkSellerRow(name: SellerTable, row: Row, scope: SellerScope) {
  if (row.workspaceId !== scope.workspaceId) throw new Error("Invalid backup workspace");
  if (row.homeShopId && !scope.shops.some(shop=>shop.id===row.homeShopId)) throw new Error("Invalid resource owner");
  if (name==="ShopGroup") {
    const ids:unknown=JSON.parse(String(row.shopIds));
    if(!Array.isArray(ids)||ids.some(id=>!scope.shops.some(shop=>shop.id===id))) throw new Error("Invalid group membership");
  }
  if ("shopRecordId" in row) {
    const shared = ["ActivityLog", "TrashEntry", "Notification"].includes(name) && row.shopRecordId === "";
    if (!shared && !scope.shops.some(shop => shop.id === row.shopRecordId)) {
      throw new Error("Invalid backup shop ownership");
    }
  }
  const keys = name === "Setting" ? settingKeys(scope) : name === "AuthWorkspaceShopSetting" ? SHOP_KEYS : null;
  if (keys && (typeof row.key !== "string" || !keys.includes(row.key))) throw new Error("Invalid backup setting");
}

// Foreign keys using globally unique IDs can otherwise point outside the restored workspace.
const links: Partial<Record<SellerTable, Record<string, SellerTable>>> = {
  CatalogSubcategory: { categoryId: "CatalogCategory" },
  CatalogBrand: { categoryId: "CatalogCategory", identityId: "CatalogBrandIdentity" },
  CatalogSubcategoryBrand: { subcategoryId: "CatalogSubcategory", brandId: "CatalogBrand" },
  CatalogModel: { subcategoryId: "CatalogSubcategory", brandId: "CatalogBrand" },
  CatalogModelSupplier: { modelId: "CatalogModel", supplierId: "CatalogSupplier" },
  CatalogModelColor: { modelId: "CatalogModel", colorId: "MockupColor" },
  ModelMedia: { modelId: "CatalogModel" },
  ProfileMedia: { profileId: "ListingProfile" },
  BlankMockup: { profileId: "ListingProfile" },
  LibraryMockup: { colorId: "MockupColor" },
  ProfileMockupLink: { profileId: "ListingProfile", libraryMockupId: "LibraryMockup" },
  ProfileTranslation: { profileId: "ListingProfile" },
  Sku: { sectionId: "Section" },
  SkuDesign: { skuId: "Sku" },
  SkuFile: { skuId: "Sku", designId: "SkuDesign" },
  GeneratedMockup: { skuId: "Sku", profileId: "ListingProfile" },
  Listing: { skuId: "Sku", profileId: "ListingProfile", sectionId: "Section" },
  ListingImage: { listingId: "Listing" },
  ListingVariation: { listingId: "Listing" },
  ListingTranslation: { listingId: "Listing" },
  SaleItem: { orderId: "SaleOrder" },
  DesignPrompt: { specId: "DesignSpec" },
  StudioImage: { promptId: "DesignPrompt" },
  ShopProfileConfig: { profileId: "ListingProfile" },
  ShopSection: { sectionId: "Section" },
};

export async function checkSellerLinks(tx: Tx, tables: Record<string, BackupTable>, scope: SellerScope) {
  const accounts = await tx.authMembership.findMany({ where: { workspaceId: scope.workspaceId }, select: { accountId: true } });
  const members = new Set(accounts.map(member => member.accountId));
  if (!members.size) throw new Error("Missing backup workspace membership");
  if (scope.workspaceId === OWNER_WORKSPACE_ID && !scope.legacyShopId &&
      (tables.Section.rows.some(row => row.etsySectionId != null) ||
       tables.ListingProfile.rows.some(row => row.shippingProfileId || row.returnPolicyId || row.readinessStateId))) {
    throw new Error("Unbound legacy records require manual review");
  }
  const targets = new Set([...scope.shops.map(s=>"shop:"+s.id), ...tables.ShopGroup.rows.map(g=>"group:"+g.id)]);
  const policies=new Set<string>();
  for (const row of tables.ResourceGrant.rows) {
    const rule=parseRule(String(row.target));
    if(rule){
      const key=String(row.kind)+":"+row.resourceId;
      if(policies.has(key)||[...rule.labels,...rule.tags].some(id=>!targets.has("group:"+id)))throw new Error("Invalid tag rule");
      policies.add(key);
    }
    if ((!rule && !targets.has(String(row.target))) || !["Section","ListingProfile","LibraryMockup","CatalogModel","MockupColor","CatalogSupplier",...(rule?fileKinds:[])].includes(String(row.kind)) ||
        !tables[String(row.kind)].rows.some(r=>r.id===row.resourceId)) throw new Error("Invalid shared resource");
  }
  for (const row of tables.Notification.rows) {
    if (typeof row.accountId !== "string" || !members.has(row.accountId)) throw new Error("Unknown notification owner");
  }
  for (const [name, parents] of Object.entries(links)) {
    if (!parents) continue;
    for (const [key, parent] of Object.entries(parents)) {
      const ids = new Map(tables[parent].rows.map(row => [row.id, row.shopRecordId]));
      for (const row of tables[name].rows) {
        const id = row[key];
        if (id === null) continue;
        if (!ids.has(id) || (ids.get(id) !== undefined && ids.get(id) !== row.shopRecordId)) {
          throw new Error(`Invalid backup relationship for ${name}.${key}`);
        }
      }
    }
  }
}

export async function backupWorkspace() {
  const scope = await getBusinessScope();
  if (!scope.system || scope.shopRecordId !== null) throw new Error("Workspace job required");
  return scope.workspaceId;
}

export async function collectBackup(now: Date = new Date()): Promise<BackupFile> {
  const workspaceId = await backupWorkspace();
  const migrations = await appliedMigrations();
  if (!migrations.length) throw new Error("Missing schema history");
  return platformPrisma.$transaction(async tx => {
    const scope = await workspaceScope(tx, workspaceId);
    const tables: Record<string, BackupTable> = {};
    for (const name of SELLER_TABLES) {
      const { delegate, fields, select, where } = sellerTable(tx, name, scope);
      const rows = await delegate.findMany({ select, where });
      for (const row of rows) checkSellerRow(name, row, scope);
      tables[name] = { fields, rows };
    }
    await checkSellerLinks(tx, tables, scope);
    // Report only counts. Unknown values and the platform's immutable shop binding stay private.
    const omittedSettings = await tx.setting.count({ where: { workspaceId, key: { notIn: [...settingKeys(scope), WORKSPACE_ETSY_SHOP_KEY] } } })
      + await tx.authWorkspaceShopSetting.count({
        where: { workspaceId: scope.workspaceId, key: { notIn: [...SHOP_KEYS] } },
      });
    return buildBackup({ createdAt: now, migrations, scope, tables, omittedSettings });
  }, { timeout: 35_000 });
}
