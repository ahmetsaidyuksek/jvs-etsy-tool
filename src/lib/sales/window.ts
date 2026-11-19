// Artimli senkron penceresi. Saf.
export const FIRST_SYNC_DAYS = 365;
export const OVERLAP_DAYS = 2;
const DAY_MS = 86_400_000;

/**
 * Etsy `min_created` (unix saniye). Ilk senkron: son 365 gun. Sonrakiler: son siparis tarihi - 2 gun; ayrica yerelde hala
 * "gonderilmedi" gorunen en eski siparis daha gerideyse oraya kadar (gonderim durumu guncellensin). 365 gunden geriye gitmez.
 */
export function computeMinCreated(args: { lastReceiptAt: Date | null; oldestOpenAt: Date | null; nowMs: number }): number {
  const floor = args.nowMs - FIRST_SYNC_DAYS * DAY_MS;
  if (!args.lastReceiptAt) return Math.floor(floor / 1000);
  let from = args.lastReceiptAt.getTime() - OVERLAP_DAYS * DAY_MS;
  if (args.oldestOpenAt) from = Math.min(from, args.oldestOpenAt.getTime() - DAY_MS);
  return Math.floor(Math.max(from, floor) / 1000);
}
