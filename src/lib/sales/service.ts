// Satis sayfasi (sunucu): Etsy siparislerini YALNIZCA OKUR ve saklar (alici bilgisi yok), maliyetleri cozer,
// Ads tablolarini saklar, donem raporu uretir. Magazaya hicbir sey yazilmaz.
import "server-only";
import { prisma } from "@/lib/db";
import { getEtsy } from "@/lib/etsy";
import type { EtsyMoney, EtsyReceiptFull } from "@/lib/etsy/types";
import { getCatalogStyle } from "@/lib/brand-catalog/tree";
import { profileModelIds } from "@/lib/brand-catalog/multi-profile";
import { getCostDefaults, getFeeConfig, getSetting, setSetting } from "@/lib/settings";
import { parseVariationModel } from "@/lib/variations/model";
import { matchListing, type AdsParsedRow } from "./ads-parse";
import { axisOf, buildReport, prorate, splitVariations, type AdsRow, type SaleLine, type SalesReport, type Totals } from "./profit";

const SYNC_KEY = "sales_synced_at";
const DAY = 86_400_000;
const FIRST_SYNC_DAYS = 365;

const cents = (m: EtsyMoney | null | undefined): number => (m && m.divisor ? Math.round((m.amount / m.divisor) * 100) : 0);
// Iptal ve TAM iade rapora girmez; kismi iade girer (iade tutari ciroyu azaltir).
const cancelled = (status: string) => /cancel|fully refunded/i.test(status);

/** Etsy basliklari HTML kodlu gelir (&#39; &amp; ...). */
export const decodeEntities = (s: string): string =>
  s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/**
 * Etsy'den siparisleri okur (GET) ve saklar. Ilk seferde son 365 gun, sonra son esitlemeden 3 gun oncesinden.
 * Doner: okunan siparis sayisi.
 */
export async function syncSales(opts: { sinceDays?: number } = {}): Promise<{ orders: number; items: number }> {
  const last = await getSetting(SYNC_KEY);
  const now = Date.now();
  const since = opts.sinceDays ? now - opts.sinceDays * DAY : last ? Number(last) - 3 * DAY : now - FIRST_SYNC_DAYS * DAY;
  const api = await getEtsy();
  let offset = 0;
  let orders = 0;
  let items = 0;
  for (let page = 0; page < 60; page++) {
    const { results } = await api.getReceiptsPage(Math.floor(since / 1000), Math.floor(now / 1000), offset, 100);
    for (const r of results) {
      await saveReceipt(r);
      orders++;
      items += r.transactions?.length ?? 0;
    }
    if (results.length < 100) break;
    offset += 100;
  }
  await setSetting(SYNC_KEY, String(now));
  return { orders, items };
}

async function saveReceipt(r: EtsyReceiptFull): Promise<void> {
  const id = String(r.receipt_id);
  const created = new Date(((r.created_timestamp ?? r.create_timestamp ?? 0) as number) * 1000);
  const data = {
    createdAt: created,
    status: (r.status ?? "").slice(0, 40),
    isPaid: r.is_paid !== false,
    subtotalCents: cents(r.subtotal),
    shippingCents: cents(r.total_shipping_cost),
    taxCents: cents(r.total_tax_cost),
    discountCents: cents(r.discount_amt),
    refundCents: (r.refunds ?? []).reduce((a, x) => a + cents(x.amount), 0),
    totalCents: cents(r.grandtotal),
    currency: r.grandtotal?.currency_code ?? "USD",
    syncedAt: new Date(),
  };
  await prisma.saleOrder.upsert({ where: { id }, create: { id, ...data }, update: data });
  for (const t of r.transactions ?? []) {
    const tid = String(t.transaction_id);
    const item = {
      orderId: id,
      etsyListingId: t.listing_id ? String(t.listing_id) : null,
      title: decodeEntities(t.title ?? "").slice(0, 200),
      quantity: Math.max(1, t.quantity ?? 1),
      priceCents: cents(t.price),
      shippingCents: cents(t.shipping_cost),
      sku: t.sku ?? null,
      variations: JSON.stringify((t.variations ?? []).map((v) => ({ name: decodeEntities(v.formatted_name ?? "").slice(0, 60), value: decodeEntities(v.formatted_value ?? "").slice(0, 60) })).filter((v) => v.name || v.value)),
    };
    await prisma.saleItem.upsert({ where: { id: tid }, create: { id: tid, ...item }, update: item });
  }
}

export async function lastSalesSync(): Promise<Date | null> {
  const v = await getSetting(SYNC_KEY);
  return v ? new Date(Number(v)) : null;
}

// --- Maliyet cozumu: profil (kombinasyon > deger > baz), yoksa katalog modeli (beden) + genel maliyetler -----------

type Variation = { name: string; value: string };
const lower = (s: string) => s.trim().toLowerCase();

async function costResolver() {
  const [listings, general] = await Promise.all([
    prisma.listing.findMany({ where: { etsyListingId: { not: null } }, select: { etsyListingId: true, profileId: true } }),
    getCostDefaults(),
  ]);
  const generalCents = Math.round((general.print + general.packaging + general.shipping + general.other) * 100);
  const profileIds = [...new Set(listings.map((l) => l.profileId).filter((x): x is string => !!x))];
  const profiles = profileIds.length
    ? await prisma.listingProfile.findMany({ where: { id: { in: profileIds } }, select: { id: true, variationsJson: true, baseCostCents: true, catalogStyle: true, catalogModels: true } })
    : [];
  const byListing = new Map(listings.map((l) => [l.etsyListingId!, l.profileId]));
  const byProfile = new Map(profiles.map((p) => [p.id, p]));
  const styleCache = new Map<string, Awaited<ReturnType<typeof getCatalogStyle>>>();
  const style = async (id: string) => {
    if (!styleCache.has(id)) styleCache.set(id, await getCatalogStyle(id));
    return styleCache.get(id) ?? null;
  };

  return async (etsyListingId: string | null, vars: Variation[]): Promise<number | null> => {
    const pid = etsyListingId ? byListing.get(etsyListingId) : null;
    const p = pid ? byProfile.get(pid) : null;
    if (!p) return null;
    const values = new Set(vars.flatMap((v) => [lower(v.value), ...(v.value.includes("/") ? [lower(v.value.slice(v.value.lastIndexOf("/") + 1))] : [])]));
    const model = parseVariationModel(p.variationsJson);
    if (model) {
      const combo = model.combos.find((c) => c.costCents != null && c.keys.every((k) => values.has(lower(k))));
      if (combo) return combo.costCents;
      for (const v of model.variations) {
        const hit = v.values.find((x) => x.costCents != null && values.has(lower(x.value)));
        if (hit) return hit.costCents!;
      }
    }
    if (p.baseCostCents != null) return p.baseCostCents;
    // Katalog modeli: beden maliyeti + genel (cok modelde Style degeri modele eslenir)
    const ids = profileModelIds(p);
    if (ids.length === 0) return null;
    const split = splitVariations(vars);
    const size = split.find((v) => axisOf(v.name) === "size")?.value;
    const styleVal = split.find((v) => axisOf(v.name) === "style")?.value;
    let modelId = ids[0];
    if (styleVal && ids.length > 1) {
      const entries = JSON.parse(p.catalogModels || "[]") as { id: string; label: string }[];
      modelId = entries.find((e) => lower(e.label) === lower(styleVal))?.id ?? ids[0];
    }
    const s = await style(modelId);
    const base = size ? s?.costs?.[size] : undefined;
    return base === undefined ? null : Math.round(base * 100) + generalCents;
  };
}

// --- Ads ---------------------------------------------------------------------------------------

export type AdsImport = { start: string; end: string; rows: number; spendCents: number; matched: number };

async function adsCandidates() {
  const [listings, items] = await Promise.all([
    prisma.listing.findMany({ where: { etsyListingId: { not: null } }, select: { etsyListingId: true, title: true } }),
    prisma.saleItem.findMany({ where: { etsyListingId: { not: null } }, select: { etsyListingId: true, title: true }, distinct: ["etsyListingId"] }),
  ]);
  return [...listings, ...items].map((x) => ({ etsyListingId: x.etsyListingId!, title: x.title }));
}

/** Yapistirilan tabloyu eslestirir (kaydetmez): onizleme. */
export async function previewAds(rows: readonly AdsParsedRow[]): Promise<(AdsParsedRow & { matchedId: string | null })[]> {
  const cands = await adsCandidates();
  return rows.map((r) => ({ ...r, matchedId: r.etsyListingId ?? matchListing(r.title, cands) }));
}

/** Donem icin Ads tablosunu kaydeder; ayni baslangic-bitis donemindeki eski kayitlar degistirilir. */
export async function saveAdsImport(start: Date, end: Date, rows: readonly AdsParsedRow[]): Promise<AdsImport> {
  const matched = await previewAds(rows);
  await prisma.$transaction([
    prisma.adsSpend.deleteMany({ where: { periodStart: start, periodEnd: end } }),
    prisma.adsSpend.createMany({
      data: matched.map((r) => ({ periodStart: start, periodEnd: end, etsyListingId: r.matchedId, title: r.title, views: r.views, clicks: r.clicks, orders: r.orders, revenueCents: r.revenueCents, spendCents: r.spendCents })),
    }),
  ]);
  return { start: start.toISOString(), end: end.toISOString(), rows: matched.length, spendCents: matched.reduce((a, r) => a + r.spendCents, 0), matched: matched.filter((r) => r.matchedId).length };
}

export async function listAdsImports(): Promise<AdsImport[]> {
  const rows = await prisma.adsSpend.findMany({ select: { periodStart: true, periodEnd: true, spendCents: true, etsyListingId: true }, orderBy: { periodStart: "desc" } });
  const by = new Map<string, AdsImport>();
  for (const r of rows) {
    const k = `${r.periodStart.toISOString()}|${r.periodEnd.toISOString()}`;
    const cur = by.get(k) ?? { start: r.periodStart.toISOString(), end: r.periodEnd.toISOString(), rows: 0, spendCents: 0, matched: 0 };
    cur.rows++;
    cur.spendCents += r.spendCents;
    if (r.etsyListingId) cur.matched++;
    by.set(k, cur);
  }
  return [...by.values()];
}

export async function deleteAdsImport(start: Date, end: Date): Promise<number> {
  return (await prisma.adsSpend.deleteMany({ where: { periodStart: start, periodEnd: end } })).count;
}

// --- Rapor -------------------------------------------------------------------------------------

async function linesIn(from: Date, to: Date, currency: string, resolve: Awaited<ReturnType<typeof costResolver>>): Promise<SaleLine[]> {
  const orders = await prisma.saleOrder.findMany({ where: { currency, createdAt: { gte: from, lt: new Date(to.getTime() + DAY) } }, include: { items: true } });
  const out: SaleLine[] = [];
  for (const o of orders) {
    if (cancelled(o.status) || !o.isPaid) continue;
    const itemsGrossCents = o.items.reduce((a, it) => a + it.priceCents * it.quantity, 0);
    for (const it of o.items) {
      let vars: Variation[] = [];
      try {
        vars = JSON.parse(it.variations) as Variation[];
      } catch {
        vars = [];
      }
      out.push({
        orderId: o.id,
        createdAt: o.createdAt,
        etsyListingId: it.etsyListingId,
        title: it.title,
        quantity: it.quantity,
        priceCents: it.priceCents,
        shippingCents: it.shippingCents,
        variations: vars,
        order: { itemsGrossCents, shippingCents: o.shippingCents, taxCents: o.taxCents, discountCents: o.discountCents, refundCents: o.refundCents, itemCount: o.items.length },
        unitCostCents: await resolve(it.etsyListingId, vars),
      });
    }
  }
  return out;
}

async function adsIn(from: Date, to: Date): Promise<AdsRow[]> {
  const rows = await prisma.adsSpend.findMany({ where: { periodStart: { lte: to }, periodEnd: { gte: from } } });
  return rows
    .map((r) => {
      const range = { from, to };
      const period = { start: r.periodStart, end: r.periodEnd };
      return {
        etsyListingId: r.etsyListingId,
        title: r.title,
        spendCents: prorate(r.spendCents, period, range),
        revenueCents: prorate(r.revenueCents, period, range),
        clicks: r.clicks,
        views: r.views,
        orders: r.orders,
      };
    })
    .filter((r) => r.spendCents > 0 || r.revenueCents > 0);
}

export type SalesPageData = { currency: string; currencies: string[]; report: SalesReport; previous: Totals; lastSync: string | null; imports: AdsImport[]; orderCount: number };

/** Donem raporu ve bir onceki esit uzunluktaki donemin toplamlari. */
export async function getSalesPage(from: Date, to: Date, requestedCurrency?: string): Promise<SalesPageData> {
  const rows = await prisma.saleOrder.findMany({ select: { currency: true }, distinct: ["currency"], orderBy: { currency: "asc" } });
  const currencies = rows.map(row => row.currency).filter(code => /^[A-Z]{3}$/.test(code));
  const currency = requestedCurrency && currencies.includes(requestedCurrency) ? requestedCurrency : currencies[0] ?? "USD";
  const [fee, resolve, lastSync, imports, orderCount] = await Promise.all([getFeeConfig(), costResolver(), lastSalesSync(), currency === "USD" ? listAdsImports() : [], prisma.saleOrder.count({ where: { currency } })]);
  const len = to.getTime() - from.getTime() + DAY;
  const pFrom = new Date(from.getTime() - len);
  const pTo = new Date(from.getTime() - DAY);
  // Bu donem ve onceki donem sorgulari paralel
  const [lines, ads, pLines, pAds] = await Promise.all([linesIn(from, to, currency, resolve), currency === "USD" ? adsIn(from, to) : [], linesIn(pFrom, pTo, currency, resolve), currency === "USD" ? adsIn(pFrom, pTo) : []]);
  const report = buildReport(lines, ads, fee, { from, to });
  const previous = buildReport(pLines, pAds, fee, { from: pFrom, to: pTo }).totals;
  return { currency, currencies, report, previous, lastSync: lastSync?.toISOString() ?? null, imports, orderCount };
}
