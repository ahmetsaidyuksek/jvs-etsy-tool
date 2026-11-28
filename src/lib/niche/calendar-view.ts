// Nis takvimi gorunum modeli: son tarihler, suzgecler, "Simdi listele" sirasi ve 12 aylik izgara. SAF.
import type { SeasonKey, SeasonOccurrence } from "@/lib/seasons/calendar";
import { nicheDeadlines, urgencyRank, type NicheDeadlines, type NichePhase } from "./deadlines";
import { NICHE_CATEGORIES, seasonNiche, type NicheCategory, type SeasonNicheInfo } from "./seasons-data";

export type CalendarFilter = { cat: NicheCategory | "all"; active: boolean };

export function parseCalendarFilter(sp: { cat?: string | null; active?: string | null }): CalendarFilter {
  const cat = (NICHE_CATEGORIES as readonly string[]).includes(sp.cat ?? "") ? (sp.cat as NicheCategory) : "all";
  return { cat, active: sp.active === "1" };
}

export type CalendarEntry<T> = { occ: SeasonOccurrence; info: SeasonNicheInfo; deadlines: NicheDeadlines; extra: T };

/** Takvim kartlarini nis bilgisi ve son tarihlerle zenginlestirir (bilgisi olmayan sezon atlanir). */
export function buildEntries<T extends { occ: SeasonOccurrence }>(cards: readonly T[], today: string): CalendarEntry<T>[] {
  const out: CalendarEntry<T>[] = [];
  for (const c of cards) {
    const info = seasonNiche(c.occ.key);
    if (!info) continue;
    out.push({ occ: c.occ, info, deadlines: nicheDeadlines(c.occ, info, today), extra: c });
  }
  return out;
}

const ACTIVE: ReadonlySet<NichePhase> = new Set(["design", "live", "lastCall"]);
export const isActivePhase = (p: NichePhase) => ACTIVE.has(p);

export function filterEntries<T>(entries: readonly CalendarEntry<T>[], f: CalendarFilter): CalendarEntry<T>[] {
  return entries.filter((e) => (f.cat === "all" || e.info.category === f.cat) && (!f.active || isActivePhase(e.deadlines.phase)));
}

/** "Simdi listele": tasarim ve satis asamasindakiler, en acil once. */
export function nowList<T>(entries: readonly CalendarEntry<T>[]): CalendarEntry<T>[] {
  return entries.filter((e) => e.deadlines.phase === "design" || e.deadlines.phase === "live").sort((a, b) => urgencyRank(a.deadlines) - urgencyRank(b.deadlines));
}

export type MonthCell = { month: string; items: { key: SeasonKey; date: string; phase: NichePhase }[] };

/** Bugunun ayindan baslayarak `count` ay; her ayda o ay icindeki etkinlik gunleri. */
export function monthGrid<T>(entries: readonly CalendarEntry<T>[], today: string, count = 12): MonthCell[] {
  const y0 = Number(today.slice(0, 4));
  const m0 = Number(today.slice(5, 7)) - 1;
  const cells: MonthCell[] = [];
  for (let i = 0; i < count; i++) {
    const y = y0 + Math.floor((m0 + i) / 12);
    const m = ((m0 + i) % 12) + 1;
    const month = `${y}-${String(m).padStart(2, "0")}`;
    cells.push({
      month,
      items: entries
        .filter((e) => e.occ.date.startsWith(month))
        .sort((a, b) => a.occ.date.localeCompare(b.occ.date))
        .map((e) => ({ key: e.occ.key, date: e.occ.date, phase: e.deadlines.phase })),
    });
  }
  return cells;
}
