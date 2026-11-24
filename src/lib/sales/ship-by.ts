// Kargo tarihi (ship-by) aciliyeti: SAF modul ("server-only" yok). Gun karsilastirmasi Europe/Istanbul takvim gunune gore.

export const SHIP_TIME_ZONE = "Europe/Istanbul";

export type ShipUrgency = "overdue" | "today" | "tomorrow" | "later" | "none";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: SHIP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Europe/Istanbul takvim gunu, "YYYY-MM-DD". */
export function istanbulDay(d: Date): string {
  return dayFmt.format(d);
}

/** "YYYY-MM-DD" iki gun arasindaki tam gun farki (b - a); saat dilimi/DST etkisi yok (UTC gece yarisi). */
export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Gecmis -> overdue, bugun -> today, yarin -> tomorrow, sonrasi -> later, tarih yoksa none. */
export function classifyShipBy(shipBy: Date | null | undefined, now: Date): ShipUrgency {
  if (!shipBy || Number.isNaN(shipBy.getTime())) return "none";
  const diff = dayDiff(istanbulDay(now), istanbulDay(shipBy));
  if (diff < 0) return "overdue";
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  return "later";
}

/** Siparisin gonderim gunune kalan gun (negatif = gecikmis); tarih yoksa null. */
export function daysUntilShip(shipBy: Date | null | undefined, now: Date): number | null {
  if (!shipBy || Number.isNaN(shipBy.getTime())) return null;
  return dayDiff(istanbulDay(now), istanbulDay(shipBy));
}

/** En erken tarih once; tarihi olmayanlar sonda. Kararli (esitlikte `tie` ile). */
export function compareShipBy(a: Date | null | undefined, b: Date | null | undefined): number {
  const x = a ? a.getTime() : Number.POSITIVE_INFINITY;
  const y = b ? b.getTime() : Number.POSITIVE_INFINITY;
  if (x === y) return 0;
  return x < y ? -1 : 1;
}

/** Gelen kutusu: gecikmis ve (en gec) yarin gonderilmesi gereken acik siparis sayilari. */
export function countShipUrgent(receipts: readonly { shipBy: Date | null }[], now: Date): { overdue: number; soon: number } {
  let overdue = 0;
  let soon = 0;
  for (const r of receipts) {
    const u = classifyShipBy(r.shipBy, now);
    if (u === "overdue") overdue++;
    else if (u === "today" || u === "tomorrow") soon++;
  }
  return { overdue, soon };
}
