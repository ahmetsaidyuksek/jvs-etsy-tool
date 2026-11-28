// Nis takvimi son tarihleri ve asamasi: SAF. Gunler "YYYY-MM-DD".
import type { SeasonOccurrence } from "@/lib/seasons/calendar";
import { addDays, diffDays } from "@/lib/seasons/dates";
import { SHIP_BUFFER_DAYS, type SeasonNicheInfo } from "./seasons-data";

/**
 * upcoming: hazirlik penceresi baslamadi
 * design:   tasarla ve listele (hazirlik baslangici <= bugun < yayinda olma tarihi)
 * live:     satis zirvesi, ilanlar yayinda olmali (yayinda olma tarihi <= bugun <= son siparis)
 * lastCall: son siparis gecti, etkinlik suruyor (yeni ilan icin gec)
 * ended:    etkinlik bitti
 */
export type NichePhase = "upcoming" | "design" | "live" | "lastCall" | "ended";

export type NicheDeadlines = {
  prepFrom: string;
  liveBy: string;
  lastOrder: string;
  endDate: string;
  phase: NichePhase;
  /** Hazirlik baslangicindan son siparise ilerleme (0-1) */
  progress: number;
  daysToLiveBy: number;
  daysToLastOrder: number;
};

export function nicheDeadlines(occ: SeasonOccurrence, info: SeasonNicheInfo, today: string): NicheDeadlines {
  const endDate = addDays(occ.date, Math.max(1, info.spanDays) - 1);
  const liveByRaw = addDays(occ.date, -info.liveByDays);
  const liveBy = liveByRaw < occ.prepFrom ? occ.prepFrom : liveByRaw;
  const lastOrderRaw = addDays(endDate, -SHIP_BUFFER_DAYS);
  const lastOrder = lastOrderRaw < liveBy ? liveBy : lastOrderRaw;
  let phase: NichePhase;
  if (today < occ.prepFrom) phase = "upcoming";
  else if (today < liveBy) phase = "design";
  else if (today <= lastOrder) phase = "live";
  else if (today <= endDate) phase = "lastCall";
  else phase = "ended";
  const span = Math.max(1, diffDays(occ.prepFrom, lastOrder));
  const progress = Math.min(1, Math.max(0, diffDays(occ.prepFrom, today) / span));
  return { prepFrom: occ.prepFrom, liveBy, lastOrder, endDate, phase, progress, daysToLiveBy: diffDays(today, liveBy), daysToLastOrder: diffDays(today, lastOrder) };
}

/** "Simdi listele" sirasi: once tasarim asamasindakiler (yayinda olma tarihi yakin olan once), sonra canli olanlar (son siparis yakin olan once). */
export function urgencyRank(d: NicheDeadlines): number {
  if (d.phase === "design") return d.daysToLiveBy;
  if (d.phase === "live") return 1000 + d.daysToLastOrder;
  return Number.POSITIVE_INFINITY;
}
