import "server-only";

async function activeSettings() {
  const { shop, workspaceId, allShops } = await getBusinessScope();
  if (shop?.source === "managed") {
    return prisma.authWorkspaceShopSetting.findMany({
      where: { workspaceId, shopRecordId: shop.id, shop: { archivedAt: null, workspaceId } },
      select: { key: true, value: true },
    });
  }
  if (!shop || allShops) return [];
  return undefined;
}
import { invalidateShopData } from "@/lib/scoped-data";
import { getBusinessScope } from "@/lib/business-scope";
import { readShopOverrides } from "@/lib/profiles/shop-config";
import { prisma } from "@/lib/db";
import { MOCKUP_BADGES_KEY, parseBadges, sanitizeBadges, type MockupBadges } from "@/lib/mockups/badges";
import {
  MOCKUP_OPTION_KEYS,
  MOCKUP_OPTION_LABELS,
  validateOptionList,
  MOCKUP_OPTION_KINDS,
  defaultMockupOptionLists,
  parseOptionList,
  type MockupOptionLists,
} from "@/lib/profile-media/options";
import { DEFAULT_FEE_CONFIG, type EtsyFeeConfig } from "@/lib/profiles/fees";
import {
  DEFAULT_WHEN_MADE,
  DEFAULT_WHO_MADE,
  WHEN_MADE,
  WHO_MADE,
  parseJsonArray,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";

export const SETTING_KEYS = {
  shippingProfileId: "default_shipping_profile_id",
  returnPolicyId: "default_return_policy_id",
  readinessStateId: "default_readiness_state_id",
  productionPartnerIds: "default_production_partner_ids",
  taxonomyId: "default_taxonomy_id",
  whoMade: "default_who_made",
  whenMade: "default_when_made",
} as const;

export async function getSetting(key: string): Promise<string | null> {
  const row = await prisma.setting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export async function deleteSetting(key: string): Promise<void> {
  await prisma.setting.deleteMany({ where: { key } });
}

export type ListingDefaults = {
  shippingProfileId: string | null;
  returnPolicyId: string | null;
  readinessStateId: string | null;
  productionPartnerIds: string[];
  taxonomyId: number | null;
  whoMade: WhoMade;
  whenMade: WhenMade;
};

export async function getListingDefaults(scopedRows?: {key:string;value:string}[]): Promise<ListingDefaults> {
  const rows = scopedRows ?? await activeSettings() ?? await prisma.setting.findMany({
    where: { key: { in: Object.values(SETTING_KEYS) } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const str = (k: string) => map.get(k) || null;
  const taxonomy = Number(map.get(SETTING_KEYS.taxonomyId));
  const who = map.get(SETTING_KEYS.whoMade) ?? "";
  const when = map.get(SETTING_KEYS.whenMade) ?? "";
  return {
    shippingProfileId: str(SETTING_KEYS.shippingProfileId),
    returnPolicyId: str(SETTING_KEYS.returnPolicyId),
    readinessStateId: str(SETTING_KEYS.readinessStateId),
    productionPartnerIds: parseJsonArray(map.get(SETTING_KEYS.productionPartnerIds)),
    taxonomyId: Number.isInteger(taxonomy) && taxonomy > 0 ? taxonomy : null,
    whoMade: (WHO_MADE as readonly string[]).includes(who) ? (who as WhoMade) : DEFAULT_WHO_MADE,
    whenMade: (WHEN_MADE as readonly string[]).includes(when) ? (when as WhenMade) : DEFAULT_WHEN_MADE,
  };
}

/** Tabs save only their own fields, so a stale hidden tab cannot overwrite another tab. */
export type ListingDefaultsScope = "all" | "general" | "production";
const PRODUCTION_FIELDS = ["whoMade", "whenMade", "productionPartnerIds"] as const;
const PRODUCTION_SETTING_KEYS: readonly string[] = PRODUCTION_FIELDS.map((field) => SETTING_KEYS[field]);

function includesScope(scope: ListingDefaultsScope, productionField: boolean): boolean {
  return scope === "all" || (scope === "production" ? productionField : !productionField);
}

export function listingDefaultsEntries(d:ListingDefaults,scope:ListingDefaultsScope="all"): [string,string|null][] {
  const entries: [string, string | null][] = [
    [SETTING_KEYS.shippingProfileId, d.shippingProfileId],
    [SETTING_KEYS.returnPolicyId, d.returnPolicyId],
    [SETTING_KEYS.readinessStateId, d.readinessStateId],
    [SETTING_KEYS.productionPartnerIds, JSON.stringify(d.productionPartnerIds)],
    [SETTING_KEYS.taxonomyId, d.taxonomyId == null ? null : String(d.taxonomyId)],
    [SETTING_KEYS.whoMade, d.whoMade],
    [SETTING_KEYS.whenMade, d.whenMade],
  ];
  return entries.filter(([key])=>includesScope(scope,PRODUCTION_SETTING_KEYS.includes(key)));
}
export async function saveListingDefaults(d:ListingDefaults,scope:ListingDefaultsScope="all"):Promise<void>{
  for(const [key,value] of listingDefaultsEntries(d,scope)){
    if (value == null) await deleteSetting(key);
    else await setSetting(key, value);
  }
}

/** Varsayilanlari esitleme kapsami: yalnizca UYGULAMANIN taslaklari ve profiller. Iceri aktarilan / yayindaki ilanlara dokunulmaz. */
export type ApplyDefaultsResult = { listings: number; profiles: number; markedDirty: number };

/** Varsayilandan listeleme verisi: bos (null) kimlikler degistirilmez; kim/ne zaman ve uretim ortaklari her zaman yazilir. */
export function defaultsPatch(d: ListingDefaults, scope: ListingDefaultsScope = "all"): Record<string, string | number> {
  const patch: Record<string, string | number> = {
    whoMade: d.whoMade,
    whenMade: d.whenMade,
    productionPartnerIds: JSON.stringify(d.productionPartnerIds),
  };
  if (d.shippingProfileId) patch.shippingProfileId = d.shippingProfileId;
  if (d.returnPolicyId) patch.returnPolicyId = d.returnPolicyId;
  if (d.readinessStateId) patch.readinessStateId = d.readinessStateId;
  if (d.taxonomyId) patch.taxonomyId = d.taxonomyId;
  return Object.fromEntries(Object.entries(patch).filter(([key]) => includesScope(scope, PRODUCTION_FIELDS.some((field) => field === key))));
}

/**
 * Ayarlardaki varsayilanlari uygulamanin TASLAK ilanlarina (origin "app", state "draft") ve tum profillere yazar.
 * Etsy'ye zaten gonderilmis taslaklar "dirty" olur: bir sonraki gonderimde Etsy taslagindaki eski degerler bunlarla degistirilir.
 * Iceri aktarilan (magaza) ilanlar ve yayindaki ilanlar degismez; Etsy'ye burada hicbir istek gitmez.
 */
export async function applyDefaultsToDrafts(d: ListingDefaults, scope: ListingDefaultsScope = "all"): Promise<ApplyDefaultsResult> {
  const patch = defaultsPatch(d, scope);
  if (Object.keys(patch).length === 0) return { listings: 0, profiles: 0, markedDirty: 0 };
  const context = await getBusinessScope();
  const { workspaceId, shopRecordId } = context;
  if (!shopRecordId) throw new Error("Select a shop before applying defaults.");
  const where = { origin: "app", state: "draft" };
  // Update already-unsynced drafts first; newly marked dirty drafts must not count twice.
  const rest = (await prisma.listing.updateMany({ where: { ...where, syncStatus: { not: "synced" } }, data: patch })).count;
  const markedDirty = (await prisma.listing.updateMany({ where: { ...where, syncStatus: "synced" }, data: { ...patch, syncStatus: "dirty" } })).count;
  const rows = await prisma.listingProfile.findMany({ select: { id: true } });
  await prisma.$transaction(async tx => {
    for (const { id: profileId } of rows) {
      const key = { workspaceId, shopRecordId, profileId };
      const where = { workspaceId_shopRecordId_profileId: key };
      const config = await tx.shopProfileConfig.findUnique({ where });
      const overrides = JSON.stringify({ ...readShopOverrides(config?.overrides ?? "{}"), ...patch });
      await tx.shopProfileConfig.upsert({ where, create: { ...key, overrides }, update: { overrides } });
    }
  });
  invalidateShopData(context);
  const profiles = rows.length;
  return { listings: markedDirty + rest, profiles, markedDirty };
}

// --- Etsy ucret ayarlari -----------------------------------------------------

export const FEE_SETTING_KEYS = {
  listingFeeCents: "fee_listing_cents",
  transactionRate: "fee_transaction_rate",
  paymentRate: "fee_payment_rate",
  paymentFixedCents: "fee_payment_fixed_cents",
  offsiteAdsRate: "fee_offsite_ads_rate",
} as const;

export async function getFeeConfig(scopedRows?: {key:string;value:string}[]): Promise<Required<EtsyFeeConfig>> {
  const rows = scopedRows ?? await activeSettings() ?? await prisma.setting.findMany({ where: { key: { in: Object.values(FEE_SETTING_KEYS) } } });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const num = (key: string, fallback: number): number => {
    const raw = map.get(key);
    if (raw == null || raw.trim() === "") return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const d = DEFAULT_FEE_CONFIG;
  return {
    listingFeeCents: num(FEE_SETTING_KEYS.listingFeeCents, d.listingFeeCents),
    transactionRate: num(FEE_SETTING_KEYS.transactionRate, d.transactionRate),
    paymentRate: num(FEE_SETTING_KEYS.paymentRate, d.paymentRate),
    paymentFixedCents: num(FEE_SETTING_KEYS.paymentFixedCents, d.paymentFixedCents),
    offsiteAdsRate: num(FEE_SETTING_KEYS.offsiteAdsRate, d.offsiteAdsRate),
  };
}

export async function saveFeeConfig(c: Required<EtsyFeeConfig>): Promise<void> {
  await setSetting(FEE_SETTING_KEYS.listingFeeCents, String(c.listingFeeCents));
  await setSetting(FEE_SETTING_KEYS.transactionRate, String(c.transactionRate));
  await setSetting(FEE_SETTING_KEYS.paymentRate, String(c.paymentRate));
  await setSetting(FEE_SETTING_KEYS.paymentFixedCents, String(c.paymentFixedCents));
  await setSetting(FEE_SETTING_KEYS.offsiteAdsRate, String(c.offsiteAdsRate));
}

/** Ucret ayarlarini siler; varsayilanlar gecerli olur. */
export async function resetFeeConfig(): Promise<void> {
  await prisma.setting.deleteMany({ where: { key: { in: Object.values(FEE_SETTING_KEYS) } } });
}

// --- Bos mockup secenekleri (Cinsiyet / Tasarim yeri / Gorunum) --------------------

export async function getMockupOptions(): Promise<MockupOptionLists> {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(MOCKUP_OPTION_KEYS) } } });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const out = defaultMockupOptionLists();
  for (const k of MOCKUP_OPTION_KINDS) out[k] = parseOptionList(map.get(MOCKUP_OPTION_KEYS[k]), k);
  return out;
}

export async function saveMockupOptions(lists: MockupOptionLists): Promise<void> {
  for (const k of MOCKUP_OPTION_KINDS) await setSetting(MOCKUP_OPTION_KEYS[k], JSON.stringify(lists[k]));
}

/** Kategori / tema listesine yeni deger ekler (varsa dokunmaz). Guncel listeyi doner. */
export async function addMockupOption(kind: "categories" | "themes", value: string): Promise<string[]> {
  const lists = await getMockupOptions();
  const v = value.trim();
  const list = lists[kind];
  if (list.some((x) => x.toLocaleLowerCase("tr") === v.toLocaleLowerCase("tr"))) return list;
  const next = [...list, v];
  const r = validateOptionList(next, MOCKUP_OPTION_LABELS[kind]);
  if (!r.ok) throw new Error(r.error);
  await setSetting(MOCKUP_OPTION_KEYS[kind], JSON.stringify(r.list));
  return r.list;
}

/** Mockup etiketleri (renk adi, "Made in USA"...). */
export async function getMockupBadges(): Promise<MockupBadges> {
  return parseBadges(await getSetting(MOCKUP_BADGES_KEY));
}

export async function saveMockupBadges(raw: unknown): Promise<MockupBadges> {
  const b = sanitizeBadges(raw);
  await setSetting(MOCKUP_BADGES_KEY, JSON.stringify(b));
  return b;
}

export async function resetMockupOptions(): Promise<void> {
  await prisma.setting.deleteMany({ where: { key: { in: Object.values(MOCKUP_OPTION_KEYS) } } });
}

// --- Genel urun maliyetleri (model maliyetine eklenir; kar hesabi) ----------------------------
// Bos urun maliyeti modelde (beden basina); burada her siparis kalemine eklenen sabit giderler (USD).

export type CostDefaults = { print: number; packaging: number; shipping: number; other: number };
export const DEFAULT_COSTS: CostDefaults = { print: 0, packaging: 0, shipping: 0, other: 0 };
export const COSTS_KEY = "cost_defaults";

export async function getCostDefaults(scopedRows?:{key:string;value:string}[]): Promise<CostDefaults> {
  scopedRows ??= await activeSettings();
  const raw = scopedRows ? scopedRows.find(r=>r.key===COSTS_KEY)?.value : (await prisma.setting.findUnique({ where: { key: COSTS_KEY } }))?.value;
  try {
    const v = JSON.parse(raw ?? "{}") as Partial<Record<keyof CostDefaults, unknown>>;
    const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1000 ? Math.round(x * 100) / 100 : 0);
    return { print: n(v.print), packaging: n(v.packaging), shipping: n(v.shipping), other: n(v.other) };
  } catch {
    return { ...DEFAULT_COSTS };
  }
}

export async function saveCostDefaults(c: CostDefaults): Promise<void> {
  await setSetting(COSTS_KEY, JSON.stringify(c));
}
