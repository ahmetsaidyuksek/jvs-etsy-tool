import "server-only";
import { prisma } from "@/lib/db";
import type { DesignCardDTO } from "@/components/designs/types";
import { INK_TONES, type InkTone } from "@/lib/profiles/types";

function asTone(v: string): InkTone {
  return (INK_TONES as readonly string[]).includes(v) ? (v as InkTone) : "any";
}

/** Bir nisin tasarimlari + hangi profillerle ilana donusturuldugu. */
export async function listDesignCards(nicheId: string): Promise<DesignCardDTO[]> {
  const designs = await prisma.design.findMany({
    where: { nicheId },
    orderBy: { displayName: "asc" },
    include: { listings: { select: { profileId: true, profile: { select: { name: true } } } } },
  });
  return designs.map((d) => {
    const counts = new Map<string, number>();
    const listedProfileIds = new Set<string>();
    for (const l of d.listings) {
      if (l.profileId) listedProfileIds.add(l.profileId);
      const name = l.profile?.name ?? "Profilsiz";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return {
      id: d.id,
      displayName: d.displayName,
      fileName: d.fileName,
      inkTone: asTone(d.inkTone),
      isMissing: d.isMissing,
      listedWith: [...counts.entries()].map(([profileName, count]) => ({ profileName, count })),
      listedProfileIds: [...listedProfileIds],
    };
  });
}

export async function getDesignDriveInfo(id: string) {
  return prisma.design.findUnique({
    where: { id },
    select: { id: true, driveFileId: true, mimeType: true, fileName: true },
  });
}

export async function setDesignInkTone(id: string, inkTone: InkTone): Promise<boolean> {
  const res = await prisma.design.updateMany({ where: { id }, data: { inkTone } });
  return res.count > 0;
}

export async function setDesignDisplayName(id: string, displayName: string): Promise<boolean> {
  const res = await prisma.design.updateMany({ where: { id }, data: { displayName } });
  return res.count > 0;
}
