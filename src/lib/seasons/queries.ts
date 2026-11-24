import "server-only";
import { prisma } from "@/lib/db";
import { loadSalesRefs } from "@/lib/sales/data";
import { resolveTransaction } from "@/lib/sales/match";
import { countsAsSale } from "@/lib/sales/parse";
import { istanbulDay } from "@/lib/sales/ship-by";
import { getSetting } from "@/lib/settings";
import { lastYearWindow, timeline, type SeasonKey, type SeasonOccurrence } from "./calendar";
import { addDays } from "./dates";
import { SECTION_SEASONS_KEY, effectiveSeason, parseSectionSeasons, sectionsBySeason, type SectionSeasonMap } from "./mapping";

export type SectionStat = {
  id: string;
  name: string;
  code: string;
  skus: number;
  draft: number;
  active: number;
  /** Uygulama ilanlarinin tumu (durumdan bagimsiz) */
  appListings: number;
  season: SeasonKey | null;
  source: "manual" | "auto" | "none";
};

export async function loadSectionSeasonMap(): Promise<SectionSeasonMap> {
  return parseSectionSeasons(await getSetting(SECTION_SEASONS_KEY));
}

/** Her bolum icin SKU / uygulama ilani sayilari ve gecerli sezon eslesmesi. Yalnizca okur. */
export async function loadSectionStats(): Promise<{ sections: SectionStat[]; map: SectionSeasonMap }> {
  const [sections, skuGroups, listingGroups, map] = await Promise.all([
    prisma.section.findMany({ select: { id: true, name: true, code: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.sku.groupBy({ by: ["sectionId"], _count: { _all: true } }),
    prisma.listing.groupBy({ by: ["sectionId", "state"], where: { origin: "app", sectionId: { not: null } }, _count: { _all: true } }),
    loadSectionSeasonMap(),
  ]);
  const skuBy = new Map(skuGroups.map((g) => [g.sectionId, g._count._all]));
  const draft = new Map<string, number>();
  const active = new Map<string, number>();
  const all = new Map<string, number>();
  for (const g of listingGroups) {
    if (!g.sectionId) continue;
    all.set(g.sectionId, (all.get(g.sectionId) ?? 0) + g._count._all);
    if (g.state === "draft") draft.set(g.sectionId, g._count._all);
    else if (g.state === "active") active.set(g.sectionId, g._count._all);
  }
  const stats = sections.map((s) => {
    const eff = effectiveSeason(map, s);
    return {
      id: s.id,
      name: s.name,
      code: s.code,
      skus: skuBy.get(s.id) ?? 0,
      draft: draft.get(s.id) ?? 0,
      active: active.get(s.id) ?? 0,
      appListings: all.get(s.id) ?? 0,
      season: eff.key,
      source: eff.source,
    };
  });
  return { sections: stats, map };
}

/** Gelen kutusu: hazirlik penceresindeki, bagli bolumu olan sezonlar ve bu bolumlerdeki uygulama ilani sayisi. */
export async function loadSeasonsInPrep(now = new Date()): Promise<{ key: string; daysLeft: number; listingCount: number }[]> {
  const today = istanbulDay(now);
  const prep = timeline(today, 12).filter((o) => o.status === "prep");
  if (prep.length === 0) return [];
  const { sections } = await loadSectionStats();
  const byseason = sectionsBySeason(
    Object.fromEntries(sections.filter((s) => s.season).map((s) => [s.id, s.season as SeasonKey])),
    sections,
  );
  const out: { key: string; daysLeft: number; listingCount: number }[] = [];
  for (const o of prep) {
    const ids = byseason.get(o.key);
    if (!ids || ids.length === 0) continue;
    const idSet = new Set(ids);
    out.push({ key: o.key, daysLeft: o.daysLeft, listingCount: sections.filter((s) => idSet.has(s.id)).reduce((n, s) => n + s.appListings, 0) });
  }
  return out;
}

export type SeasonCard = {
  occ: SeasonOccurrence;
  sections: SectionStat[];
  totals: { skus: number; draft: number; active: number };
  /** Gecen yil ayni hazirlik penceresinde bu bolumlerin sattigi adet */
  lastYearQty: number;
  lastYearWindow: { from: string; to: string };
};

/** Sezon takvimi sayfasi verisi: 12 aylik zaman cizelgesi + bolum sayilari + gecen yilin satislari. Yalnizca okur. */
export async function loadSeasonCalendar(now = new Date()): Promise<{ cards: SeasonCard[]; sections: SectionStat[]; today: string }> {
  const today = istanbulDay(now);
  const occs = timeline(today, 12);
  const { sections } = await loadSectionStats();
  const mapFromEffective = Object.fromEntries(sections.filter((s) => s.season).map((s) => [s.id, s.season as SeasonKey]));
  const bySeason = sectionsBySeason(mapFromEffective, sections);

  // Gecen yilin pencerelerinin birlesimi icin tek sorgu; bolum adi kalem -> ilan/SKU kodu eslesmesinden (Satislar ile ayni mantik)
  const windows = occs.map((o) => lastYearWindow(o.key, o.year, o.leadDays));
  const minFrom = windows.reduce((m, w) => (w.from < m ? w.from : m), windows[0]?.from ?? today);
  const maxTo = windows.reduce((m, w) => (w.to > m ? w.to : m), windows[0]?.to ?? today);
  const hasLinked = occs.some((o) => (bySeason.get(o.key)?.length ?? 0) > 0);
  const sold: { day: string; sectionName: string | null; qty: number }[] = [];
  if (hasLinked) {
    const [refs, rows] = await Promise.all([
      loadSalesRefs(),
      prisma.etsyTransaction.findMany({
        where: { createdAt: { gte: new Date(`${minFrom}T00:00:00Z`), lt: new Date(`${addDays(maxTo, 2)}T00:00:00Z`) } },
        select: { etsyListingId: true, sku: true, quantity: true, createdAt: true, receipt: { select: { status: true, isPaid: true } } },
      }),
    ]);
    for (const t of rows) {
      if (!countsAsSale(t.receipt)) continue;
      sold.push({ day: istanbulDay(t.createdAt), sectionName: resolveTransaction(refs.index, t).sectionName, qty: t.quantity });
    }
  }
  const nameById = new Map(sections.map((s) => [s.id, s.name]));

  const cards: SeasonCard[] = occs.map((occ, i) => {
    const ids = bySeason.get(occ.key) ?? [];
    const secs = sections.filter((s) => ids.includes(s.id));
    const names = new Set(ids.map((id) => nameById.get(id)));
    const w = windows[i];
    const lastYearQty = sold.filter((s) => s.sectionName && names.has(s.sectionName) && s.day >= w.from && s.day <= w.to).reduce((n, s) => n + s.qty, 0);
    return {
      occ,
      sections: secs,
      totals: { skus: secs.reduce((n, s) => n + s.skus, 0), draft: secs.reduce((n, s) => n + s.draft, 0), active: secs.reduce((n, s) => n + s.active, 0) },
      lastYearQty,
      lastYearWindow: w,
    };
  });
  return { cards, sections, today };
}
