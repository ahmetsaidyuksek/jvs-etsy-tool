// Mockup sayfasi secimi: "Ana gorsel" siralamasi ve filtreler. SAF (istemci ve sunucu ortak; "server-only" yok).
//
// Ana gorsel: profil baglantisi (ProfileMockupLink.isPrimary; profil + etkin renk basina en fazla bir tane). Ilanda, bir ana
// gorselden uretilen gorsel ilk siraya konur; birden fazla ana gorsel varsa mockup baglanti sirasina (rank) gore dizilir.
import type { PlanMockup, RenderJob } from "./plan";

type KeyInfo = { primary: boolean; rank: number };

/** Anahtar listesini siralar: once ana gorselden uretilenler (rank, sonra mevcut sira), sonra kalanlar (mevcut sira korunur). */
export function orderPrimaryFirst(keys: readonly string[], infoOf: (key: string) => KeyInfo | undefined): string[] {
  const indexed = keys.map((key, i) => ({ key, i, info: infoOf(key) }));
  const primaries = indexed.filter((x) => x.info?.primary).sort((a, b) => a.info!.rank - b.info!.rank || a.i - b.i);
  const rest = indexed.filter((x) => !x.info?.primary);
  return [...primaries, ...rest].map((x) => x.key);
}

/**
 * Elle eklenen gorseli yerine koyar: ana gorselse ana gorseller blogunun sonuna (rank sirasiyla), degilse sona. Kullanicinin elle
 * verdigi sira bozulmaz.
 */
export function insertKey(order: readonly string[], key: string, infoOf: (key: string) => KeyInfo | undefined): string[] {
  if (order.includes(key)) return [...order];
  const mine = infoOf(key);
  if (!mine?.primary) return [...order, key];
  let at = 0;
  while (at < order.length) {
    const o = infoOf(order[at]);
    if (!o?.primary || o.rank > mine.rank) break;
    at++;
  }
  return [...order.slice(0, at), key, ...order.slice(at)];
}

/**
 * Varsayilan secim: her tasarim icin ilk uyumlu isi (isler tasarim, sonra mockup sirasinda) — o tasarim icin ana gorsel isi varsa
 * o tercih edilir; sonuc ana gorsel basta olacak sekilde siralanir. En fazla `max` adet.
 */
export function defaultSelectionPrimaryAware(
  jobs: readonly Pick<RenderJob, "key" | "designId" | "mockupId">[],
  mockups: ReadonlyMap<string, Pick<PlanMockup, "isPrimary" | "rank">>,
  max: number,
): string[] {
  const picked = new Map<string, string>();
  for (const j of jobs) {
    const cur = picked.get(j.designId);
    if (cur === undefined) {
      picked.set(j.designId, j.key);
      continue;
    }
    const curJob = jobs.find((x) => x.key === cur);
    if (curJob && !mockups.get(curJob.mockupId)?.isPrimary && mockups.get(j.mockupId)?.isPrimary) picked.set(j.designId, j.key);
  }
  const keys = [...picked.values()];
  const mockupOf = new Map(jobs.map((j) => [j.key, j.mockupId]));
  const info = (key: string): KeyInfo | undefined => {
    const m = mockups.get(mockupOf.get(key) ?? "");
    return m ? { primary: m.isPrimary, rank: m.rank } : undefined;
  };
  return orderPrimaryFirst(keys, info).slice(0, max);
}

// --- Filtreler -------------------------------------------------------------------------------------

/** Bos liste = o boyutta filtre yok. Mockup, her dolu boyutta en az bir secime uymali. */
export type MockupFilters = { garmentTypes: string[]; genders: string[]; views: string[]; placements: string[] };
export const EMPTY_MOCKUP_FILTERS: MockupFilters = { garmentTypes: [], genders: [], views: [], placements: [] };

export const hasActiveFilters = (f: MockupFilters): boolean => f.garmentTypes.length + f.genders.length + f.views.length + f.placements.length > 0;

type Filterable = Pick<PlanMockup, "garmentType" | "genders" | "views" | "placements">;

export function mockupMatchesFilters(m: Filterable, f: MockupFilters): boolean {
  const anyOf = (wanted: readonly string[], have: readonly string[]) => wanted.length === 0 || have.some((h) => wanted.includes(h));
  return (
    (f.garmentTypes.length === 0 || f.garmentTypes.includes(m.garmentType)) &&
    anyOf(f.genders, m.genders) &&
    anyOf(f.views, m.views) &&
    anyOf(f.placements, m.placements)
  );
}

/** Filtreye uyan gorsellerin anahtarlari (girdi sirasinda). `mockupOf`: anahtar -> mockup kimligi. */
export function visibleKeys<T extends { key: string; mockupId: string }>(
  images: readonly T[],
  mockups: ReadonlyMap<string, Filterable>,
  f: MockupFilters,
): string[] {
  if (!hasActiveFilters(f)) return images.map((i) => i.key);
  return images.filter((i) => {
    const m = mockups.get(i.mockupId);
    return m ? mockupMatchesFilters(m, f) : false;
  }).map((i) => i.key);
}

export type FilterOptions = { garmentTypes: string[]; genders: string[]; views: string[]; placements: string[] };

/** Plan mockup'larindaki kullanilan degerler (ilk gorulme sirasinda, tekrarsiz). */
export function collectFilterOptions(mockups: Iterable<Filterable>): FilterOptions {
  const out: FilterOptions = { garmentTypes: [], genders: [], views: [], placements: [] };
  const add = (list: string[], v: string) => {
    if (v && !list.includes(v)) list.push(v);
  };
  for (const m of mockups) {
    add(out.garmentTypes, m.garmentType);
    for (const v of m.genders) add(out.genders, v);
    for (const v of m.views) add(out.views, v);
    for (const v of m.placements) add(out.placements, v);
  }
  return out;
}

/**
 * "Tumunu sec": yalnizca GORUNEN (filtreye uyan) gorselleri secime ekler (ana gorsel kuralina gore yerlestirilir), en fazla `slots`
 * secime ulasana kadar. Gizli (filtre disi) mevcut secimlere dokunmaz.
 */
export function selectVisible(order: readonly string[], visible: readonly string[], slots: number, infoOf: (key: string) => KeyInfo | undefined): string[] {
  let next = [...order];
  for (const key of visible) {
    if (next.length >= slots) break;
    next = insertKey(next, key, infoOf);
  }
  return next;
}

/** "Temizle": yalnizca gorunen gorselleri secimden cikarir; gizli secimler kalir. */
export function clearVisible(order: readonly string[], visible: readonly string[]): string[] {
  const v = new Set(visible);
  return order.filter((k) => !v.has(k));
}
