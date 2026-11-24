// ABD Etsy sezonlari (tisort satici icin): tarih kurallari, hazirlik suresi ve zaman cizelgesi. SAF modul.
import { addDays, diffDays, easterSunday, lastWeekday, nthWeekday, ymd } from "./dates";

export const SEASON_KEYS = [
  "newYear",
  "superBowl",
  "valentines",
  "stPatricks",
  "easter",
  "teacherWeek",
  "mothersDay",
  "graduation",
  "memorialDay",
  "pride",
  "fathersDay",
  "july4",
  "backToSchool",
  "laborDay",
  "halloween",
  "thanksgiving",
  "blackFriday",
  "christmas",
] as const;
export type SeasonKey = (typeof SEASON_KEYS)[number];

export const isSeasonKey = (v: unknown): v is SeasonKey => typeof v === "string" && (SEASON_KEYS as readonly string[]).includes(v);

export type SeasonDef = {
  key: SeasonKey;
  /** Varsayilan hazirlik suresi (gun): alici aramalari bayramdan haftalar once yukselir */
  leadDays: number;
  /** Verilen yil icin bayram gunu */
  date: (year: number) => string;
};

const LEAD_DEFAULT = 45;

export const SEASONS: readonly SeasonDef[] = [
  { key: "newYear", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 1, 1) },
  // Super Bowl: Subat'in 2. Pazari (yaklasik)
  { key: "superBowl", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 2, 0, 2) },
  { key: "valentines", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 2, 14) },
  { key: "stPatricks", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 3, 17) },
  { key: "easter", leadDays: LEAD_DEFAULT, date: easterSunday },
  // Ogretmenler Haftasi: Mayis'ta Pazartesi baslayan ilk tam hafta
  { key: "teacherWeek", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 5, 1, 1) },
  { key: "mothersDay", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 5, 0, 2) },
  // Mezuniyet: Mayis sonuna dogru (sabit 20 Mayis)
  { key: "graduation", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 5, 20) },
  { key: "memorialDay", leadDays: LEAD_DEFAULT, date: (y) => lastWeekday(y, 5, 1) },
  { key: "pride", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 6, 1) },
  { key: "fathersDay", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 6, 0, 3) },
  { key: "july4", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 7, 4) },
  { key: "backToSchool", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 8, 1) },
  { key: "laborDay", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 9, 1, 1) },
  { key: "halloween", leadDays: 60, date: (y) => ymd(y, 10, 31) },
  { key: "thanksgiving", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 11, 4, 4) },
  // Black Friday = Sukran Gunu'nun ertesi (Cyber Monday 3 gun sonra)
  { key: "blackFriday", leadDays: LEAD_DEFAULT, date: (y) => addDays(nthWeekday(y, 11, 4, 4), 1) },
  { key: "christmas", leadDays: 75, date: (y) => ymd(y, 12, 25) },
];

const BY_KEY = new Map(SEASONS.map((s) => [s.key, s]));
export const seasonDef = (key: SeasonKey): SeasonDef => BY_KEY.get(key)!;

/** Bir sezonun verilen yildaki gunu. */
export const seasonDate = (key: SeasonKey, year: number): string => seasonDef(key).date(year);

export type SeasonStatus = "prep" | "soon" | "past";

export type SeasonOccurrence = {
  key: SeasonKey;
  year: number;
  /** Bayram gunu */
  date: string;
  /** Hazirliga baslama gunu (date - leadDays) */
  prepFrom: string;
  leadDays: number;
  /** Bayrama kalan gun (gecmisse negatif) */
  daysLeft: number;
  status: SeasonStatus;
};

/** Hazirlik penceresindeyse "prep", bayram gectiyse "past", digerleri "soon" (yaklasiyor). */
export function seasonStatus(today: string, date: string, leadDays: number): SeasonStatus {
  const daysLeft = diffDays(today, date);
  if (daysLeft < 0) return "past";
  return daysLeft <= leadDays ? "prep" : "soon";
}

export function occurrence(key: SeasonKey, year: number, today: string, leadDays?: number): SeasonOccurrence {
  const def = seasonDef(key);
  const lead = leadDays ?? def.leadDays;
  const date = def.date(year);
  return { key, year, date, prepFrom: addDays(date, -lead), leadDays: lead, daysLeft: diffDays(today, date), status: seasonStatus(today, date, lead) };
}

/** Gecmis sezonlar bu kadar gun boyunca "Gecti" olarak zaman cizelgesinde kalir. */
export const PAST_VISIBLE_DAYS = 14;

/** Zaman cizelgesi: bugunden (son PAST_VISIBLE_DAYS gun dahil) `months` ay ileriye tum sezon olusumlari, tarihe gore sirali. */
export function timeline(today: string, months = 12): SeasonOccurrence[] {
  const year = Number(today.slice(0, 4));
  const from = addDays(today, -PAST_VISIBLE_DAYS);
  const to = addDays(today, Math.round(months * 30.4375));
  const out: SeasonOccurrence[] = [];
  for (const y of [year - 1, year, year + 1, year + 2]) {
    for (const s of SEASONS) {
      const o = occurrence(s.key, y, today);
      if (o.date >= from && o.date <= to) out.push(o);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

/** Gecen yilin ayni sezonunun hazirlik penceresi [from, to] (to dahil): satislari karsilastirmak icin. `year` = bu yilin bayram yili. */
export function lastYearWindow(key: SeasonKey, year: number, leadDays?: number): { from: string; to: string } {
  const def = seasonDef(key);
  const to = def.date(year - 1);
  return { from: addDays(to, -(leadDays ?? def.leadDays)), to };
}
