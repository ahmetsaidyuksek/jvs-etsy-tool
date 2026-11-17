import "server-only";
import { prisma } from "@/lib/db";

export type NicheListItem = {
  id: string;
  name: string;
  driveFolderId: string;
  isActive: boolean;
  lastSyncedAt: Date | null;
  designCount: number;
  lightCount: number;
  darkCount: number;
  anyCount: number;
};

export async function listNiches(): Promise<NicheListItem[]> {
  const [niches, groups] = await Promise.all([
    prisma.niche.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
    prisma.design.groupBy({ by: ["nicheId", "inkTone"], _count: { _all: true } }),
  ]);
  const tones = new Map<string, { light: number; dark: number; any: number }>();
  for (const g of groups) {
    const t = tones.get(g.nicheId) ?? { light: 0, dark: 0, any: 0 };
    if (g.inkTone === "light") t.light += g._count._all;
    else if (g.inkTone === "dark") t.dark += g._count._all;
    else t.any += g._count._all;
    tones.set(g.nicheId, t);
  }
  return niches.map((n) => {
    const t = tones.get(n.id) ?? { light: 0, dark: 0, any: 0 };
    return {
      id: n.id,
      name: n.name,
      driveFolderId: n.driveFolderId,
      isActive: n.isActive,
      lastSyncedAt: n.lastSyncedAt,
      designCount: t.light + t.dark + t.any,
      lightCount: t.light,
      darkCount: t.dark,
      anyCount: t.any,
    };
  });
}

export async function getNiche(id: string) {
  return prisma.niche.findUnique({ where: { id } });
}
