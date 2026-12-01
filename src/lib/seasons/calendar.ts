// ABD Etsy sezonlari (tisort satici icin): tarih kurallari, hazirlik suresi ve zaman cizelgesi. SAF modul.
import { addDays, diffDays, easterSunday, hanukkahStart, lastWeekday, nthWeekday, ymd } from "./dates";

export const SEASON_KEYS = [
  "newYear",
  "blackHistory",
  "superBowl",
  "valentines",
  "mardiGras",
  "womensHistory",
  "stPatricks",
  "autismAwareness",
  "easter",
  "earthDay",
  "mentalHealth",
  "cincoDeMayo",
  "teacherWeek",
  "nursesWeek",
  "mothersDay",
  "graduation",
  "memorialDay",
  "pride",
  "summerVacation",
  "fathersDay",
  "juneteenth",
  "july4",
  "backToSchool",
  "gameDay",
  "laborDay",
  "grandparentsDay",
  "hispanicHeritage",
  "fallSeason",
  "breastCancer",
  "halloween",
  "diaDeMuertos",
  "veteransDay",
  "thanksgiving",
  "blackFriday",
  "hanukkah",
  "christmas",
  "mlkDay",
  "lunarNewYear",
  "hundredDays",
  "presidentsDay",
  "readAcrossAmerica",
  "piDay",
  "marchMadness",
  "springBreak",
  "downSyndromeDay",
  "aprilFools",
  "passover",
  "siblingsDay",
  "eidAlFitr",
  "firefighterDay",
  "kentuckyDerby",
  "militaryMonth",
  "policeWeek",
  "weddingSeason",
  "camping",
  "friendshipDay",
  "dogDay",
  "childhoodCancer",
  "suicidePrevention",
  "patriotDay",
  "oktoberfest",
  "roshHashanah",
  "indigenousPeoples",
  "bossDay",
  "diwali",
  "electionDay",
  "diabetesAwareness",
  "smallBusiness",
  "uglySweater",
  "kwanzaa",
  "winterSeason",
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

/** Tarih tablolari (degisken bayramlar; tabloda olmayan yil icin yaklasik varsayilan). */
const LUNAR_NEW_YEAR: Record<number, string> = { 2025: "2025-01-29", 2026: "2026-02-17", 2027: "2027-02-06", 2028: "2028-01-26", 2029: "2029-02-13", 2030: "2030-02-03", 2031: "2031-01-23", 2032: "2032-02-11", 2033: "2033-01-31", 2034: "2034-02-19", 2035: "2035-02-08" };
const PASSOVER: Record<number, string> = { 2025: "2025-04-12", 2026: "2026-04-01", 2027: "2027-04-21", 2028: "2028-04-10", 2029: "2029-03-30", 2030: "2030-04-17", 2031: "2031-04-07", 2032: "2032-03-26", 2033: "2033-04-13", 2034: "2034-04-03", 2035: "2035-04-23" };
const EID_AL_FITR: Record<number, string> = { 2025: "2025-03-30", 2026: "2026-03-20", 2027: "2027-03-09", 2028: "2028-02-26", 2029: "2029-02-14", 2030: "2030-02-04", 2031: "2031-01-24", 2032: "2032-01-14", 2033: "2033-01-02", 2034: "2034-12-12", 2035: "2035-12-01" };
const ROSH_HASHANAH: Record<number, string> = { 2025: "2025-09-22", 2026: "2026-09-11", 2027: "2027-10-01", 2028: "2028-09-20", 2029: "2029-09-09", 2030: "2030-09-27", 2031: "2031-09-17", 2032: "2032-09-05", 2033: "2033-09-23", 2034: "2034-09-13", 2035: "2035-10-03" };
const DIWALI: Record<number, string> = { 2025: "2025-10-20", 2026: "2026-11-08", 2027: "2027-10-29", 2028: "2028-10-17", 2029: "2029-11-05", 2030: "2030-10-26", 2031: "2031-11-14", 2032: "2032-11-02", 2033: "2033-10-22", 2034: "2034-11-10", 2035: "2035-10-30" };
const fromTable = (t: Record<number, string>, y: number, m: number, d: number): string => t[y] ?? ymd(y, m, d);


export const SEASONS: readonly SeasonDef[] = [
  { key: "newYear", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 1, 1) },
  // Siyahi Tarihi Ayi: Subat boyunca
  { key: "blackHistory", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 2, 1) },
  // Super Bowl: Subat'in 2. Pazari (yaklasik)
  { key: "superBowl", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 2, 0, 2) },
  { key: "valentines", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 2, 14) },
  // Mardi Gras (Fat Tuesday): Paskalyadan 47 gun once
  { key: "mardiGras", leadDays: LEAD_DEFAULT, date: (y) => addDays(easterSunday(y), -47) },
  // Kadin Tarihi Ayi: Mart boyunca
  { key: "womensHistory", leadDays: 30, date: (y) => ymd(y, 3, 1) },
  { key: "stPatricks", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 3, 17) },
  // Otizm farkindalik/kabul ayi: Nisan (2 Nisan farkindalik gunu)
  { key: "autismAwareness", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 4, 2) },
  { key: "easter", leadDays: LEAD_DEFAULT, date: easterSunday },
  { key: "earthDay", leadDays: 30, date: (y) => ymd(y, 4, 22) },
  // Ruh sagligi farkindalik ayi: Mayis boyunca
  { key: "mentalHealth", leadDays: 30, date: (y) => ymd(y, 5, 1) },
  { key: "cincoDeMayo", leadDays: 30, date: (y) => ymd(y, 5, 5) },
  // Ogretmenler Haftasi: Mayis'ta Pazartesi baslayan ilk tam hafta
  { key: "teacherWeek", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 5, 1, 1) },
  // Hemsireler Haftasi: 6-12 Mayis
  { key: "nursesWeek", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 5, 6) },
  { key: "mothersDay", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 5, 0, 2) },
  // Mezuniyet: Mayis sonuna dogru (sabit 20 Mayis)
  { key: "graduation", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 5, 20) },
  { key: "memorialDay", leadDays: LEAD_DEFAULT, date: (y) => lastWeekday(y, 5, 1) },
  { key: "pride", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 6, 1) },
  // Yaz tatili / aile gezisi / cruise / aile bulusmasi: Haziran ortasi
  { key: "summerVacation", leadDays: 60, date: (y) => ymd(y, 6, 15) },
  { key: "fathersDay", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 6, 0, 3) },
  { key: "juneteenth", leadDays: 30, date: (y) => ymd(y, 6, 19) },
  { key: "july4", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 7, 4) },
  { key: "backToSchool", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 8, 1) },
  // Amerikan futbolu sezonu (lise/kolej/NFL): Eylul basi
  { key: "gameDay", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 9, 1) },
  { key: "laborDay", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 9, 1, 1) },
  // Buyukanne/buyukbaba gunu: Labor Day sonrasindaki Pazar
  { key: "grandparentsDay", leadDays: LEAD_DEFAULT, date: (y) => addDays(nthWeekday(y, 9, 1, 1), 6) },
  // Hispanik Miras Ayi: 15 Eylul - 15 Ekim
  { key: "hispanicHeritage", leadDays: 30, date: (y) => ymd(y, 9, 15) },
  // Sonbahar (pumpkin spice, fall vibes): ekinoks
  { key: "fallSeason", leadDays: 50, date: (y) => ymd(y, 9, 22) },
  // Meme kanseri farkindalik ayi: Ekim boyunca
  { key: "breastCancer", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 10, 1) },
  { key: "halloween", leadDays: 60, date: (y) => ymd(y, 10, 31) },
  { key: "diaDeMuertos", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 11, 1) },
  { key: "veteransDay", leadDays: LEAD_DEFAULT, date: (y) => ymd(y, 11, 11) },
  { key: "thanksgiving", leadDays: LEAD_DEFAULT, date: (y) => nthWeekday(y, 11, 4, 4) },
  // Black Friday = Sukran Gunu'nun ertesi (Cyber Monday 3 gun sonra)
  { key: "blackFriday", leadDays: LEAD_DEFAULT, date: (y) => addDays(nthWeekday(y, 11, 4, 4), 1) },
  { key: "hanukkah", leadDays: LEAD_DEFAULT, date: hanukkahStart },
  { key: "christmas", leadDays: 75, date: (y) => ymd(y, 12, 25) },
  // --- Ek etkinlikler (meslek gunleri, farkindalik aylari, kulturel bayramlar, yasam tarzi sezonlari)
  { key: "mlkDay", leadDays: 30, date: (y) => nthWeekday(y, 1, 1, 3) },
  { key: "lunarNewYear", leadDays: 35, date: (y) => fromTable(LUNAR_NEW_YEAR, y, 2, 1) },
  { key: "hundredDays", leadDays: 35, date: (y) => ymd(y, 2, 10) },
  { key: "presidentsDay", leadDays: 21, date: (y) => nthWeekday(y, 2, 1, 3) },
  { key: "readAcrossAmerica", leadDays: 35, date: (y) => ymd(y, 3, 2) },
  { key: "piDay", leadDays: 21, date: (y) => ymd(y, 3, 14) },
  { key: "marchMadness", leadDays: 30, date: (y) => nthWeekday(y, 3, 4, 3) },
  { key: "springBreak", leadDays: 40, date: (y) => ymd(y, 3, 15) },
  { key: "downSyndromeDay", leadDays: 30, date: (y) => ymd(y, 3, 21) },
  { key: "aprilFools", leadDays: 21, date: (y) => ymd(y, 4, 1) },
  { key: "passover", leadDays: 30, date: (y) => fromTable(PASSOVER, y, 4, 10) },
  { key: "siblingsDay", leadDays: 25, date: (y) => ymd(y, 4, 10) },
  { key: "eidAlFitr", leadDays: 35, date: (y) => fromTable(EID_AL_FITR, y, 4, 1) },
  { key: "firefighterDay", leadDays: 30, date: (y) => ymd(y, 5, 4) },
  { key: "kentuckyDerby", leadDays: 30, date: (y) => nthWeekday(y, 5, 6, 1) },
  { key: "militaryMonth", leadDays: 30, date: (y) => ymd(y, 5, 1) },
  { key: "policeWeek", leadDays: 30, date: (y) => ymd(y, 5, 15) },
  { key: "weddingSeason", leadDays: 60, date: (y) => ymd(y, 5, 15) },
  { key: "camping", leadDays: 45, date: (y) => ymd(y, 6, 1) },
  { key: "friendshipDay", leadDays: 25, date: (y) => nthWeekday(y, 8, 0, 1) },
  { key: "dogDay", leadDays: 30, date: (y) => ymd(y, 8, 26) },
  { key: "childhoodCancer", leadDays: 30, date: (y) => ymd(y, 9, 1) },
  { key: "suicidePrevention", leadDays: 30, date: (y) => ymd(y, 9, 10) },
  { key: "patriotDay", leadDays: 25, date: (y) => ymd(y, 9, 11) },
  { key: "oktoberfest", leadDays: 35, date: (y) => nthWeekday(y, 9, 6, 3) },
  { key: "roshHashanah", leadDays: 30, date: (y) => fromTable(ROSH_HASHANAH, y, 9, 20) },
  { key: "indigenousPeoples", leadDays: 25, date: (y) => nthWeekday(y, 10, 1, 2) },
  { key: "bossDay", leadDays: 21, date: (y) => ymd(y, 10, 16) },
  { key: "diwali", leadDays: 30, date: (y) => fromTable(DIWALI, y, 11, 1) },
  { key: "electionDay", leadDays: 45, date: (y) => addDays(nthWeekday(y, 11, 1, 1), 1) },
  { key: "diabetesAwareness", leadDays: 30, date: (y) => ymd(y, 11, 1) },
  { key: "smallBusiness", leadDays: 40, date: (y) => addDays(nthWeekday(y, 11, 4, 4), 2) },
  { key: "uglySweater", leadDays: 45, date: (y) => nthWeekday(y, 12, 5, 3) },
  { key: "kwanzaa", leadDays: 35, date: (y) => ymd(y, 12, 26) },
  { key: "winterSeason", leadDays: 50, date: (y) => ymd(y, 12, 21) },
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
