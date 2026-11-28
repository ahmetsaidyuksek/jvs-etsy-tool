// Yapilacaklar icin: tasarim/satis asamasindaki sezonlara bagli, hala "fikir" durumundaki takip edilen nisler. Yalnizca okur.
import "server-only";
import { prisma } from "@/lib/db";
import { isSeasonKey, timeline } from "@/lib/seasons/calendar";
import { istanbulDay } from "@/lib/seasons/dates";
import { nicheDeadlines } from "./deadlines";
import { seasonNiche } from "./seasons-data";

export async function loadPendingNicheIdeas(now = new Date()): Promise<{ key: string; count: number; daysToLiveBy: number }[]> {
  const rows = await prisma.nicheIdea.groupBy({ by: ["seasonKey"], where: { status: "idea", seasonKey: { not: null } }, _count: { _all: true } });
  if (rows.length === 0) return [];
  const today = istanbulDay(now);
  const active = new Map<string, number>();
  for (const occ of timeline(today, 12)) {
    const info = seasonNiche(occ.key);
    if (!info) continue;
    const d = nicheDeadlines(occ, info, today);
    if (d.phase === "design" || d.phase === "live") active.set(occ.key, d.daysToLiveBy);
  }
  return rows
    .filter((r) => isSeasonKey(r.seasonKey) && active.has(r.seasonKey))
    .map((r) => ({ key: r.seasonKey as string, count: r._count._all, daysToLiveBy: active.get(r.seasonKey as string) ?? 0 }))
    .sort((a, b) => a.daysToLiveBy - b.daysToLiveBy);
}
