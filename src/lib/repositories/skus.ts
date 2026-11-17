import "server-only";
import { prisma } from "@/lib/db";
import { INK_TONES, type InkTone } from "@/lib/profiles/types";
import { FILE_ROLES, type FileRole, type SkuCardDTO } from "@/lib/sections/types";

function asTone(v: string): InkTone {
  return (INK_TONES as readonly string[]).includes(v) ? (v as InkTone) : "any";
}

function asRole(v: string): FileRole {
  return (FILE_ROLES as readonly string[]).includes(v) ? (v as FileRole) : "other";
}

const ROLE_ORDER: Record<FileRole, number> = { front: 0, back: 1, sleeve: 2, other: 3 };

/** Bir bölümün SKU'ları: dosyalar (ön dosya başta) ve hangi profillerle ilan oldukları. */
export async function listSkuCards(sectionId: string, opts: { readyOnly?: boolean } = {}): Promise<SkuCardDTO[]> {
  const skus = await prisma.sku.findMany({
    where: { sectionId, ...(opts.readyOnly ? { status: "ready" } : {}) },
    orderBy: { number: "asc" },
    include: {
      files: { orderBy: { createdAt: "asc" } },
      listings: { select: { profileId: true, profile: { select: { name: true } } } },
    },
  });
  return skus.map((s) => {
    const counts = new Map<string, number>();
    const listedProfileIds = new Set<string>();
    for (const l of s.listings) {
      if (l.profileId) listedProfileIds.add(l.profileId);
      const name = l.profile?.name ?? "Profilsiz";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const files = s.files
      .map((f) => ({ id: f.id, role: asRole(f.role), fileName: f.fileName, status: f.status }))
      .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
    return {
      id: s.id,
      code: s.code,
      displayName: s.displayName,
      inkTone: asTone(s.inkTone),
      status: s.status === "ready" ? "ready" : "draft",
      files,
      listedWith: [...counts.entries()].map(([profileName, count]) => ({ profileName, count })),
      listedProfileIds: [...listedProfileIds],
    };
  });
}

/** Küçük resim için: SKU'nun ön dosyası, yoksa ilk yüklenmiş dosyası. */
export async function getSkuThumbnailFile(skuId: string) {
  const files = await prisma.skuFile.findMany({
    where: { skuId, status: "uploaded", driveFileId: { not: null } },
    select: { id: true, role: true, driveFileId: true, mimeType: true },
    orderBy: { createdAt: "asc" },
  });
  return files.find((f) => f.role === "front") ?? files[0] ?? null;
}

export async function getSkuFileDriveInfo(fileId: string) {
  return prisma.skuFile.findUnique({
    where: { id: fileId },
    select: { id: true, driveFileId: true, mimeType: true, fileName: true, status: true },
  });
}

export async function setSkuInkTone(id: string, inkTone: InkTone): Promise<boolean> {
  const res = await prisma.sku.updateMany({ where: { id }, data: { inkTone } });
  return res.count > 0;
}

export async function setSkuDisplayName(id: string, displayName: string): Promise<boolean> {
  const res = await prisma.sku.updateMany({ where: { id }, data: { displayName } });
  return res.count > 0;
}

export async function updateSku(
  id: string,
  data: { displayName?: string; inkTone?: InkTone; notes?: string | null },
): Promise<boolean> {
  const res = await prisma.sku.updateMany({ where: { id }, data });
  return res.count > 0;
}
