// Takvim yardimcilari: SAF, saat dilimsiz. Gunler "YYYY-MM-DD" metni; aritmetik UTC gece yarisiyla yapilir (DST etkisi yok).

export const pad2 = (n: number) => String(n).padStart(2, "0");
export const ymd = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(d)}`;

const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

export function addDays(day: string, n: number): string {
  return new Date(toMs(day) + n * 86_400_000).toISOString().slice(0, 10);
}

/** b - a (gun). */
export function diffDays(a: string, b: string): number {
  return Math.round((toMs(b) - toMs(a)) / 86_400_000);
}

/** 0 = Pazar ... 6 = Cumartesi */
export function weekday(day: string): number {
  return new Date(toMs(day)).getUTCDay();
}

/** Ayin n. (1 tabanli) haftanin gunu (ornegin Mayis'in 2. Pazari: nthWeekday(y, 5, 0, 2)). */
export function nthWeekday(year: number, month: number, dow: number, n: number): string {
  const first = weekday(ymd(year, month, 1));
  const day = 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
  return ymd(year, month, day);
}

/** Ayin son haftanin gunu (Memorial Day: son Pazartesi). */
export function lastWeekday(year: number, month: number, dow: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDow = weekday(ymd(year, month, lastDay));
  return ymd(year, month, lastDay - ((lastDow - dow + 7) % 7));
}

/** Paskalya (Bati, Gregoryen) — Meeus/Jones/Butcher computus. */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(year, month, day);
}

const istanbulFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });

/** Europe/Istanbul takvim gunu, "YYYY-MM-DD". */
export function istanbulDay(d: Date): string {
  return istanbulFmt.format(d);
}

/** Hanuka'nin ilk tam gunu (ilk mum bir onceki aksam yakilir). Ibrani takvimi hesaplanmaz; bilinen yillar tablodan, digerleri 10 Aralik. */
const HANUKKAH: Record<number, string> = {
  2024: "2024-12-26",
  2025: "2025-12-15",
  2026: "2026-12-05",
  2027: "2027-12-25",
  2028: "2028-12-13",
  2029: "2029-12-02",
  2030: "2030-12-21",
  2031: "2031-12-10",
  2032: "2032-11-28",
  2033: "2033-12-17",
  2034: "2034-12-07",
  2035: "2035-12-26",
};
export function hanukkahStart(year: number): string {
  return HANUKKAH[year] ?? ymd(year, 12, 10);
}
