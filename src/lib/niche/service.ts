// Nis bulucu servisi: Etsy acik aramasi (yalnizca GET, API anahtari), analiz, 6 saatlik onbellek, onceki aramayla kiyas,
// kendi ilan kapsami ve takip listesi. Magazaya hicbir sey yazilmaz.
import "server-only";
import { prisma } from "@/lib/db";
import { EtsyApiError, getPublicEtsy, type EtsyApi } from "@/lib/etsy";
import { isSeasonKey, type SeasonKey } from "@/lib/seasons/calendar";
import { suggestSeason } from "@/lib/seasons/mapping";
import { analyzeNiche, scoreNiche, toNicheListing, topListings, type NicheMetrics, type Opportunity, type TopListing } from "./analyze";
import { IDEA_STATUSES, isIdeaStatus, type IdeaStatus } from "./ideas";
import { apparelize, normalizeKeyword, textMatchesKeyword } from "./keyword";

export { IDEA_STATUSES, type IdeaStatus };

/** Ayni arama bu sure icinde tekrar Etsy'ye gitmez. */
export const CACHE_HOURS = 6;
/** Kiyas icin onceki arama en az bu kadar eski olmali. */
const COMPARE_MIN_HOURS = 20;
const KEEP_DAYS = 365;
const KEEP_ROWS = 2000;

export class NicheError extends Error {
  constructor(
    readonly key: "niche.err.empty" | "niche.err.noKey" | "niche.err.rateLimit" | "niche.err.etsy",
    readonly params: Record<string, string | number> = {},
  ) {
    super(key);
    this.name = "NicheError";
  }
}

export type SearchOptions = { appendShirt: boolean; minPrice?: number | null; maxPrice?: number | null; refresh?: boolean };

export type NicheIdeaDTO = { id: string; keyword: string; seasonKey: SeasonKey | null; status: IdeaStatus; priority: number; notes: string; updatedAt: string };

export type NicheResult = {
  id: string;
  /** Aranan ifade (filtreler haric) */
  keyword: string;
  /** Onbellek anahtari: ifade + fiyat filtresi */
  cacheKey: string;
  createdAt: string;
  fromCache: boolean;
  metrics: NicheMetrics;
  opportunity: Opportunity;
  top: TopListing[];
  previous: { createdAt: string; total: number; score: number; frontMedianFav: number } | null;
  coverage: { count: number; listings: { id: string; title: string; state: string }[] };
  idea: NicheIdeaDTO | null;
  suggestedSeason: SeasonKey | null;
};


export function cacheKeyOf(keyword: string, minPrice?: number | null, maxPrice?: number | null): string {
  const lo = minPrice && minPrice > 0 ? minPrice : null;
  const hi = maxPrice && maxPrice > 0 ? maxPrice : null;
  return lo || hi ? `${keyword} [$${lo ?? 0}-${hi ?? ""}]` : keyword;
}

/** Saklanan "ifade [$a-b]" anahtarindan ifadeyi geri alir. */
export const keywordOfCacheKey = (k: string): string => k.replace(/\s\[\$[^\]]*\]$/, "");

type StoredRow = { id: string; keyword: string; total: number; score: number; metrics: string; top: string; createdAt: Date };

function parseRow(row: StoredRow): { metrics: NicheMetrics; opportunity: Opportunity; top: TopListing[] } | null {
  try {
    const m = JSON.parse(row.metrics) as { metrics?: NicheMetrics; opportunity?: Opportunity };
    if (!m.metrics || !m.opportunity) return null;
    return { metrics: m.metrics, opportunity: m.opportunity, top: JSON.parse(row.top) as TopListing[] };
  } catch {
    return null;
  }
}

function toIdeaDTO(r: { id: string; keyword: string; seasonKey: string | null; status: string; priority: number; notes: string; updatedAt: Date }): NicheIdeaDTO {
  return {
    id: r.id,
    keyword: r.keyword,
    seasonKey: isSeasonKey(r.seasonKey) ? r.seasonKey : null,
    status: isIdeaStatus(r.status) ? r.status : "idea",
    priority: r.priority,
    notes: r.notes,
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** Kendi ilanlarimdan (uygulama + ice aktarilan) baslik ya da etiketleri ifadenin tum anlamli sozcuklerini icerenler. */
export async function coverageFor(keyword: string): Promise<NicheResult["coverage"]> {
  const rows = await prisma.listing.findMany({ select: { id: true, title: true, tags: true, state: true }, take: 5000 });
  const hits = rows.filter((r) => {
    let tags: string[] = [];
    try {
      tags = JSON.parse(r.tags) as string[];
    } catch {
      /* bozuk etiket JSON'u yok sayilir */
    }
    return textMatchesKeyword(`${r.title} ${tags.join(" ")}`, keyword);
  });
  return { count: hits.length, listings: hits.slice(0, 8).map((r) => ({ id: r.id, title: r.title, state: r.state })) };
}

async function decorate(row: StoredRow, fromCache: boolean): Promise<NicheResult | null> {
  const parsed = parseRow(row);
  if (!parsed) return null;
  const keyword = keywordOfCacheKey(row.keyword);
  const before = new Date(row.createdAt.getTime() - COMPARE_MIN_HOURS * 3_600_000);
  const [prev, coverage, idea] = await Promise.all([
    prisma.nicheSearch.findFirst({ where: { keyword: row.keyword, createdAt: { lt: before } }, orderBy: { createdAt: "desc" } }),
    coverageFor(keyword),
    prisma.nicheIdea.findUnique({ where: { keyword } }),
  ]);
  const prevParsed = prev ? parseRow(prev) : null;
  return {
    id: row.id,
    keyword,
    cacheKey: row.keyword,
    createdAt: row.createdAt.toISOString(),
    fromCache,
    ...parsed,
    previous: prev && prevParsed ? { createdAt: prev.createdAt.toISOString(), total: prev.total, score: prev.score, frontMedianFav: prevParsed.metrics.favorites.frontMedian } : null,
    coverage,
    idea: idea ? toIdeaDTO(idea) : null,
    suggestedSeason: suggestSeason(keyword, ""),
  };
}

function mapEtsyError(err: unknown): never {
  if (err instanceof EtsyApiError) {
    if (err.status === 429) throw new NicheError("niche.err.rateLimit");
    if (err.status === 401 || err.status === 403) throw new NicheError("niche.err.noKey");
    throw new NicheError("niche.err.etsy", { message: err.message.slice(0, 200) });
  }
  throw err;
}

export type SearchDeps = { api?: Pick<EtsyApi, "searchActiveListings">; now?: Date };

/** Arar ya da onbellekten doner. Etsy cagrisi: en fazla 3 GET (alaka 2 sayfa + en yeniler 1 sayfa). */
export async function searchNiche(raw: string, opts: SearchOptions, deps: SearchDeps = {}): Promise<NicheResult> {
  const keyword = opts.appendShirt ? apparelize(raw) : normalizeKeyword(raw);
  if (keyword.length < 2) throw new NicheError("niche.err.empty");
  const now = deps.now ?? new Date();
  const key = cacheKeyOf(keyword, opts.minPrice, opts.maxPrice);

  if (!opts.refresh) {
    const cached = await prisma.nicheSearch.findFirst({ where: { keyword: key, createdAt: { gte: new Date(now.getTime() - CACHE_HOURS * 3_600_000) } }, orderBy: { createdAt: "desc" } });
    if (cached) {
      const r = await decorate(cached, true);
      if (r) return r;
    }
  }

  if (!deps.api && !process.env.ETSY_API_KEY) throw new NicheError("niche.err.noKey");
  const api = deps.api ?? getPublicEtsy();
  const base = { keywords: keyword, minPrice: opts.minPrice ?? undefined, maxPrice: opts.maxPrice ?? undefined, limit: 100 };
  let page1, page2, newest;
  try {
    page1 = await api.searchActiveListings({ ...base, sortOn: "score", sortOrder: "desc", offset: 0 });
    page2 = page1.count > 100 ? await api.searchActiveListings({ ...base, sortOn: "score", sortOrder: "desc", offset: 100 }) : { count: page1.count, results: [] };
    newest = page1.count > 0 ? await api.searchActiveListings({ ...base, sortOn: "created", sortOrder: "desc", offset: 0 }) : { count: 0, results: [] };
  } catch (err) {
    mapEtsyError(err);
  }
  const sample = [...page1.results, ...page2.results].map(toNicheListing);
  const metrics = analyzeNiche({ keyword, total: page1.count, sample, newest: newest.results.map(toNicheListing), now });
  const opportunity = scoreNiche(metrics);
  const top = topListings(sample, now);
  const row = await prisma.nicheSearch.create({
    data: { keyword: key, total: metrics.total, score: opportunity.score, metrics: JSON.stringify({ metrics, opportunity }), top: JSON.stringify(top), createdAt: now },
  });
  await pruneSearches(now);
  const result = await decorate(row, false);
  if (!result) throw new NicheError("niche.err.etsy", { message: "parse" });
  return result;
}

async function pruneSearches(now: Date): Promise<void> {
  await prisma.nicheSearch.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } } });
  const extra = await prisma.nicheSearch.findMany({ orderBy: { createdAt: "desc" }, skip: KEEP_ROWS, select: { id: true } });
  if (extra.length) await prisma.nicheSearch.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
}

export async function getSearch(id: string): Promise<NicheResult | null> {
  const row = await prisma.nicheSearch.findUnique({ where: { id } });
  return row ? decorate(row, true) : null;
}

export type RecentSearch = { id: string; keyword: string; cacheKey: string; total: number; score: number; createdAt: string; runs: number; firstTotal: number };

/** Son aramalar: anahtar basina en yeni kayit, kac kez arandigi ve ilk aramadaki toplam (rekabet egilimi icin). */
export async function listRecentSearches(limit = 30): Promise<RecentSearch[]> {
  const rows = await prisma.nicheSearch.findMany({ orderBy: { createdAt: "desc" }, take: 600, select: { id: true, keyword: true, total: true, score: true, createdAt: true } });
  const by = new Map<string, RecentSearch>();
  for (const r of rows) {
    const cur = by.get(r.keyword);
    if (!cur) by.set(r.keyword, { id: r.id, keyword: keywordOfCacheKey(r.keyword), cacheKey: r.keyword, total: r.total, score: r.score, createdAt: r.createdAt.toISOString(), runs: 1, firstTotal: r.total });
    else {
      cur.runs++;
      cur.firstTotal = r.total;
    }
  }
  return [...by.values()].slice(0, limit);
}

// --- Takip listesi -----------------------------------------------------------

export type IdeaInput = { keyword: string; seasonKey: SeasonKey | null; status: IdeaStatus; priority: number; notes: string };

export type IdeaRow = NicheIdeaDTO & { lastScore: number | null; lastTotal: number | null; lastSearchId: string | null; lastSearchedAt: string | null; coverage: number };

export async function upsertIdea(input: IdeaInput): Promise<NicheIdeaDTO> {
  const keyword = normalizeKeyword(input.keyword);
  if (keyword.length < 2) throw new NicheError("niche.err.empty");
  const data = { seasonKey: input.seasonKey, status: input.status, priority: Math.min(3, Math.max(1, Math.round(input.priority))), notes: input.notes.slice(0, 2000) };
  const row = await prisma.nicheIdea.upsert({ where: { keyword }, create: { keyword, ...data }, update: data });
  return toIdeaDTO(row);
}

/**
 * Fikirlere ekler (takvimdeki +, Prompt uretici). Zaten varsa DOKUNMAZ (durum/oncelik/not korunur);
 * yalnizca sezonu bossa verilen sezonu yazar. Doner: fikir ve yeni mi.
 */
export async function addIdea(rawKeyword: string, seasonKey: SeasonKey | null): Promise<{ idea: NicheIdeaDTO; created: boolean }> {
  const keyword = normalizeKeyword(rawKeyword);
  if (keyword.length < 2) throw new NicheError("niche.err.empty");
  const cur = await prisma.nicheIdea.findUnique({ where: { keyword } });
  if (cur) {
    const row = !cur.seasonKey && seasonKey ? await prisma.nicheIdea.update({ where: { id: cur.id }, data: { seasonKey } }) : cur;
    return { idea: toIdeaDTO(row), created: false };
  }
  return { idea: toIdeaDTO(await prisma.nicheIdea.create({ data: { keyword, seasonKey } })), created: true };
}

/** Prompt uretici icin hafif fikir listesi: her fikirden kac prompt uretildigiyle. */
export type IdeaLite = NicheIdeaDTO & { promptCount: number };
export async function listIdeasLite(): Promise<IdeaLite[]> {
  const [ideas, counts] = await Promise.all([
    prisma.nicheIdea.findMany({ orderBy: [{ priority: "asc" }, { updatedAt: "desc" }] }),
    prisma.designPrompt.groupBy({ by: ["ideaId"], where: { ideaId: { not: null } }, _count: { _all: true } }),
  ]);
  const by = new Map(counts.map((c) => [c.ideaId, c._count._all]));
  return ideas.map((i) => ({ ...toIdeaDTO(i), promptCount: by.get(i.id) ?? 0 }));
}

/** Bir fikirden prompt uretilince: durumu "Fikir" ise "Tasarlaniyor" olur (diger durumlara dokunulmaz). */
export async function markIdeasDesigning(ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return (await prisma.nicheIdea.updateMany({ where: { id: { in: [...ids] }, status: "idea" }, data: { status: "designing" } })).count;
}

export async function updateIdea(id: string, patch: Partial<Omit<IdeaInput, "keyword">>): Promise<NicheIdeaDTO | null> {
  const cur = await prisma.nicheIdea.findUnique({ where: { id } });
  if (!cur) return null;
  const row = await prisma.nicheIdea.update({
    where: { id },
    data: {
      ...(patch.seasonKey !== undefined ? { seasonKey: patch.seasonKey } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.priority !== undefined ? { priority: Math.min(3, Math.max(1, Math.round(patch.priority))) } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes.slice(0, 2000) } : {}),
    },
  });
  return toIdeaDTO(row);
}

export async function deleteIdea(id: string): Promise<{ keyword: string } | null> {
  const cur = await prisma.nicheIdea.findUnique({ where: { id }, select: { keyword: true } });
  if (!cur) return null;
  await prisma.nicheIdea.delete({ where: { id } });
  return cur;
}

/** Takip listesi: son arama puani/toplami ve kendi ilan kapsami ile. */
export async function listIdeas(): Promise<IdeaRow[]> {
  const ideas = await prisma.nicheIdea.findMany({ orderBy: [{ priority: "asc" }, { updatedAt: "desc" }] });
  if (ideas.length === 0) return [];
  const [searches, listings] = await Promise.all([
    prisma.nicheSearch.findMany({ where: { keyword: { in: ideas.map((i) => i.keyword) } }, orderBy: { createdAt: "desc" }, select: { id: true, keyword: true, score: true, total: true, createdAt: true } }),
    prisma.listing.findMany({ select: { title: true, tags: true }, take: 5000 }),
  ]);
  const latest = new Map<string, (typeof searches)[number]>();
  for (const s of searches) if (!latest.has(s.keyword)) latest.set(s.keyword, s);
  const texts = listings.map((l) => {
    let tags: string[] = [];
    try {
      tags = JSON.parse(l.tags) as string[];
    } catch {
      /* yok say */
    }
    return `${l.title} ${tags.join(" ")}`;
  });
  return ideas.map((i) => {
    const s = latest.get(i.keyword);
    return {
      ...toIdeaDTO(i),
      lastScore: s?.score ?? null,
      lastTotal: s?.total ?? null,
      lastSearchId: s?.id ?? null,
      lastSearchedAt: s?.createdAt.toISOString() ?? null,
      coverage: texts.filter((t) => textMatchesKeyword(t, i.keyword)).length,
    };
  });
}

/** Sezon basina takip edilen fikirlerin durum sayilari (takvim icin). */
export async function ideaCountsBySeason(): Promise<Map<SeasonKey, Record<IdeaStatus, number>>> {
  const rows = await prisma.nicheIdea.groupBy({ by: ["seasonKey", "status"], where: { seasonKey: { not: null } }, _count: { _all: true } });
  const out = new Map<SeasonKey, Record<IdeaStatus, number>>();
  for (const r of rows) {
    if (!isSeasonKey(r.seasonKey) || !isIdeaStatus(r.status)) continue;
    const cur = out.get(r.seasonKey) ?? { idea: 0, designing: 0, listed: 0, dropped: 0 };
    cur[r.status] += r._count._all;
    out.set(r.seasonKey, cur);
  }
  return out;
}

/** Takip listesindeki anahtar sozcukler (takvimde isaretlemek icin): anahtar -> durum. */
export async function ideaStatusByKeyword(): Promise<Map<string, IdeaStatus>> {
  const rows = await prisma.nicheIdea.findMany({ select: { keyword: true, status: true } });
  return new Map(rows.map((r) => [r.keyword, isIdeaStatus(r.status) ? r.status : "idea"]));
}
