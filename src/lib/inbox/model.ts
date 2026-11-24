// "Yapilacaklar" gelen kutusu: SAF toplama mantigi (I/O yok, "server-only" yok). Veri `InboxData` olarak enjekte edilir;
// cikti, metni ceviri anahtarlariyla belirten gorevlerdir (arayuz `inbox.tasks.<taskKey>.title|action` anahtarlarini cevirir).

import { buildWizardHref } from "@/lib/wizard/state";

export const INBOX_CATEGORIES = ["orders", "stock", "listings", "seasons", "seo", "reviews", "mockups", "connections", "health"] as const;
export type InboxCategoryId = (typeof INBOX_CATEGORIES)[number];

export type InboxTaskKey =
  | "ordersUnprinted"
  | "shipOverdue"
  | "shipSoon"
  | "seasonPrep"
  | "stockLow"
  | "listingsReadiness"
  | "listingsNeverSent"
  | "listingsDirty"
  | "seoLow"
  | "reviewsLow"
  | "listingsError"
  | "skusNoListings"
  | "skusNoMockups"
  | "profileColors"
  | "etsyDisconnected"
  | "etsyTokenStale"
  | "driveDisconnected"
  | "driveNoRoot"
  | "cronSecretMissing"
  | "syncIssues"
  | "syncErrors";

export type InboxTask = {
  /** Ornek kimligi (ayni gorev anahtari birden cok kez gelebilir: profil basina) */
  id: string;
  taskKey: InboxTaskKey;
  category: InboxCategoryId;
  /** Ceviri yer tutucu degerleri */
  vars: Record<string, string | number>;
  /** Rozet sayisi (kac oge etkileniyor); sayisiz gorevlerde 0 */
  count: number;
  href: string;
};

export type InboxCategory = { id: InboxCategoryId; tasks: InboxTask[]; total: number };

export type InboxData = {
  orders: {
    unprintedItems: number;
    unprintedOrders: number;
    /** Kargo tarihi gecmis acik siparis sayisi (gonderilmemis, iptal edilmemis) */
    shipOverdue: number;
    /** Kargo tarihi bugun ya da yarin olan acik siparis sayisi */
    shipSoon: number;
  };
  /** Dusuk stoktaki (miktar <= esik) bos urun satirlari */
  stock: { lowItems: number };
  listings: { readinessErrors: number; neverSent: number; dirty: number; pushErrors: number };
  /** Hazirlik penceresindeki sezonlar ve baglanan bolumlerindeki uygulama ilani sayisi (yalnizca bagli bolumu olanlar) */
  seasons: { prep: { key: string; daysLeft: number; listingCount: number }[] };
  /** SEO puani 50'nin altindaki uygulama ilanlari sayisi */
  seo: { lowScore: number };
  /** Son 30 gunde <=3 yildizli ve henuz "gordum" isaretlenmemis yorum sayisi */
  reviews: { lowUnseen: number };
  mockups: {
    /** Tasarimi olan (hazir) ama hic ilani olmayan SKU'lar */
    skusWithoutListings: { id: string; sectionId: string }[];
    /** Ilani olan ama uretilmis (yuklenmis) mockup'i olmayan SKU sayisi */
    skusWithoutMockups: number;
    /** Aktif profillerde yuklenmis bos mockup'i olmayan renkler */
    profilesMissingColors: { id: string; name: string; colors: string[] }[];
  };
  connections: {
    etsyConnected: boolean;
    /** Etsy baglanti kaydi en son kac gun once guncellendi (yenileme jetonu ~90 gun gecerli); bilinmiyorsa null */
    etsyTokenAgeDays: number | null;
    driveConnected: boolean;
    driveRootFolder: boolean;
    cronSecretOk: boolean;
  };
  health: { syncPending: number; syncKindsWithIssues: number; syncErrorKinds: number };
};

/** Yenileme jetonu (~90 gun) bu kadar gun kullanilmazsa uyarilir. */
export const ETSY_TOKEN_STALE_DAYS = 75;
export const PROFILE_COLOR_LIST_MAX = 4;
/** Hazirlik penceresindeki bir sezonun bagli bolumlerinde en az bu kadar uygulama ilani beklenir; azsa gorev cikar. */
export const SEASON_MIN_LISTINGS = 10;

const MAX_SKU_IDS_IN_LINK = 40;

/** Ilani olmayan SKU'lar: "Yeni urun" sihirbazinin Mockup adimi (tek bolumse bolum ve SKU'lar on secili). */
export function mockupLinkForSkus(skus: readonly { id: string; sectionId: string }[]): string {
  const sections = new Set(skus.map((s) => s.sectionId));
  if (skus.length === 0 || sections.size !== 1) return buildWizardHref({ step: "mockup" });
  const ids = skus.slice(0, MAX_SKU_IDS_IN_LINK).map((s) => s.id);
  return buildWizardHref({ step: "mockup", section: skus[0].sectionId, skus: ids });
}

export function buildInbox(d: InboxData): InboxCategory[] {
  const tasks: InboxTask[] = [];
  const add = (category: InboxCategoryId, taskKey: InboxTaskKey, count: number, href: string, vars: Record<string, string | number> = {}, idSuffix = "") =>
    tasks.push({ id: `${taskKey}${idSuffix}`, taskKey, category, count, href, vars: { count, ...vars } });

  // Siparisler: kargo tarihi gecmis / yakin olanlar en ustte
  if (d.orders.shipOverdue > 0) add("orders", "shipOverdue", d.orders.shipOverdue, "/satislar/baski");
  if (d.orders.shipSoon > 0) add("orders", "shipSoon", d.orders.shipSoon, "/satislar/baski");
  if (d.orders.unprintedItems > 0) {
    add("orders", "ordersUnprinted", d.orders.unprintedItems, "/satislar?view=siparis&print=unprinted", { orders: d.orders.unprintedOrders });
  }

  // Stok
  if (d.stock.lowItems > 0) add("stock", "stockLow", d.stock.lowItems, "/satislar/stok");

  // Ilanlar (yalnizca uygulama ilanlari)
  if (d.listings.pushErrors > 0) add("listings", "listingsError", d.listings.pushErrors, "/listings?origin=app&sync=error");
  if (d.listings.readinessErrors > 0) add("listings", "listingsReadiness", d.listings.readinessErrors, "/listings?origin=app&ready=errors");
  if (d.listings.neverSent > 0) add("listings", "listingsNeverSent", d.listings.neverSent, "/listings?origin=app&sync=local");
  if (d.listings.dirty > 0) add("listings", "listingsDirty", d.listings.dirty, "/listings?origin=app&sync=dirty");

  // Sezonlar: hazirlik penceresindeki sezonda bagli bolumlerde ilan az
  for (const s of d.seasons.prep) {
    if (s.listingCount >= SEASON_MIN_LISTINGS) continue;
    add("seasons", "seasonPrep", s.listingCount, "/bolumler/takvim", { seasonKey: s.key, days: s.daysLeft, min: SEASON_MIN_LISTINGS }, `:${s.key}`);
  }

  // SEO (yalnizca uygulama ilanlari)
  if (d.seo.lowScore > 0) add("seo", "seoLow", d.seo.lowScore, "/satislar/performans?seo=low");

  // Yorumlar: dusuk puanli ve gorulmemis
  if (d.reviews.lowUnseen > 0) add("reviews", "reviewsLow", d.reviews.lowUnseen, "/satislar/yorumlar?rating=low&unseen=1&period=30");

  // Mockup
  const noListings = d.mockups.skusWithoutListings;
  if (noListings.length > 0) add("mockups", "skusNoListings", noListings.length, mockupLinkForSkus(noListings));
  if (d.mockups.skusWithoutMockups > 0) add("mockups", "skusNoMockups", d.mockups.skusWithoutMockups, "/mockup");
  for (const p of d.mockups.profilesMissingColors) {
    if (p.colors.length === 0) continue;
    const shown = p.colors.slice(0, PROFILE_COLOR_LIST_MAX).join(", ");
    const more = p.colors.length - PROFILE_COLOR_LIST_MAX;
    add("mockups", "profileColors", p.colors.length, `/profiles/${encodeURIComponent(p.id)}#bos-mockup`, { name: p.name, colors: more > 0 ? `${shown} +${more}` : shown }, `:${p.id}`);
  }

  // Baglantilar
  const c = d.connections;
  if (!c.etsyConnected) add("connections", "etsyDisconnected", 0, "/settings#baglanti");
  else if (c.etsyTokenAgeDays !== null && c.etsyTokenAgeDays >= ETSY_TOKEN_STALE_DAYS) {
    add("connections", "etsyTokenStale", 0, "/settings#baglanti", { days: c.etsyTokenAgeDays });
  }
  if (!c.driveConnected) add("connections", "driveDisconnected", 0, "/settings#drive");
  else if (!c.driveRootFolder) add("connections", "driveNoRoot", 0, "/settings#drive");
  if (!c.cronSecretOk) add("connections", "cronSecretMissing", 0, "/sistem/saglik#ortam");

  // Saglik
  if (d.health.syncPending > 0) add("health", "syncIssues", d.health.syncPending, "/sistem/saglik", { kinds: d.health.syncKindsWithIssues });
  if (d.health.syncErrorKinds > 0) add("health", "syncErrors", d.health.syncErrorKinds, "/sistem/saglik");

  return INBOX_CATEGORIES.map((id) => {
    const list = tasks.filter((t) => t.category === id);
    return { id, tasks: list, total: list.length };
  }).filter((cat) => cat.total > 0);
}

export function inboxTaskTotal(cats: readonly InboxCategory[]): number {
  return cats.reduce((n, c) => n + c.total, 0);
}

/** Baglanti kaydinin yasi (gun); kayit yoksa null. */
export function ageInDays(updatedAt: Date | null, now: Date): number | null {
  if (!updatedAt) return null;
  return Math.max(0, Math.floor((now.getTime() - updatedAt.getTime()) / 86_400_000));
}
