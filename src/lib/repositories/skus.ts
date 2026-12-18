import "server-only";
import { prisma } from "@/lib/db";
import { INK_TONES, type InkTone } from "@/lib/profiles/types";
import { FILE_ROLES, type FileRole, type SkuCardDTO, type SkuDesignDTO } from "@/lib/sections/types";

function asTone(v: string): InkTone {
  return (INK_TONES as readonly string[]).includes(v) ? (v as InkTone) : "any";
}

function asRole(v: string): FileRole {
  return (FILE_ROLES as readonly string[]).includes(v) ? (v as FileRole) : "front";
}

const ROLE_ORDER: Record<FileRole, number> = Object.fromEntries(FILE_ROLES.map((r, i) => [r, i])) as Record<FileRole, number>;

function toDesignDTOs(
  designs: { id: string; number: number; inkTone: string; person?: string; originalName: string | null; files: { id: string; role: string; fileName: string; status: string }[] }[],
): SkuDesignDTO[] {
  return [...designs]
    .sort((a, b) => a.number - b.number)
    .map((d) => ({
      id: d.id,
      number: d.number,
      inkTone: asTone(d.inkTone),
      person: d.person ?? "",
      originalName: d.originalName,
      files: d.files
        .map((f) => ({ id: f.id, role: asRole(f.role), fileName: f.fileName, status: f.status }))
        .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]),
    }));
}

const skuInclude = {
  designs: { orderBy: { number: "asc" as const }, include: { files: { orderBy: { createdAt: "asc" as const } } } },
  listings: { select: { profileId: true, profile: { select: { name: true } } } },
} as const;

type SkuWithRelations = Awaited<ReturnType<typeof findSkus>>[number];

function findSkus(where: { sectionId?: string; id?: string; status?: string }) {
  return prisma.sku.findMany({ where, orderBy: { number: "asc" }, include: skuInclude });
}

function toCard(s: SkuWithRelations): SkuCardDTO {
  const counts = new Map<string, number>();
  const listedProfileIds = new Set<string>();
  for (const l of s.listings) {
    if (l.profileId) listedProfileIds.add(l.profileId);
    const name = l.profile?.name ?? "No profile";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const designs = toDesignDTOs(s.designs);
  return {
    id: s.id,
    code: s.code,
    displayName: s.code,
    inkTone: asTone(s.inkTone),
    status: s.status === "ready" ? "ready" : "draft",
    designCount: designs.length,
    designs,
    listedWith: [...counts.entries()].map(([profileName, count]) => ({ profileName, count })),
    listedProfileIds: [...listedProfileIds],
  };
}

/** Bir bölümün SKU'ları: tasarımlar (numara sırasıyla, dosyalarıyla) ve hangi profillerle ilan oldukları. */
export async function listSkuCards(sectionId: string, opts: { readyOnly?: boolean } = {}): Promise<SkuCardDTO[]> {
  const skus = await findSkus({ sectionId, ...(opts.readyOnly ? { status: "ready" } : {}) });
  return skus.map(toCard);
}

/** Tek SKU (SKU sayfası için); bölümüyle birlikte. */
export async function getSkuDetail(skuId: string): Promise<{ sku: SkuCardDTO; sectionId: string; sectionName: string; notes: string | null } | null> {
  const row = await prisma.sku.findUnique({ where: { id: skuId }, include: { ...skuInclude, section: { select: { id: true, name: true } } } });
  if (!row) return null;
  return { sku: toCard(row), sectionId: row.section.id, sectionName: row.section.name, notes: row.notes };
}

/** Küçük resim için: SKU'nun ilk tasarımının ön dosyası, yoksa ilk yüklenmiş dosyası. */
export async function getSkuThumbnailFile(skuId: string) {
  const files = await prisma.skuFile.findMany({
    where: { skuId, status: "uploaded", driveFileId: { not: null } },
    select: { id: true, role: true, driveFileId: true, mimeType: true, design: { select: { number: true } } },
  });
  files.sort((a, b) => a.design.number - b.design.number || ROLE_ORDER[asRole(a.role)] - ROLE_ORDER[asRole(b.role)]);
  return files.find((f) => f.role === "front") ?? files[0] ?? null;
}

export async function getSkuFileDriveInfo(fileId: string) {
  return prisma.skuFile.findUnique({
    where: { id: fileId },
    select: { id: true, driveFileId: true, mimeType: true, fileName: true, status: true },
  });
}

export type GeneratedMockupGroup = {
  profileId: string;
  profileName: string;
  items: { id: string; fileName: string; designNumber: number; inListing: boolean }[];
};

/** SKU'nun Drive'a yuklenmis uretilen mockup'lari, profile gore gruplu (SKU sayfasindaki liste). */
export async function listGeneratedMockups(skuId: string): Promise<GeneratedMockupGroup[]> {
  const rows = await prisma.generatedMockup.findMany({
    where: { skuId, status: "uploaded" },
    orderBy: [{ designNumber: "asc" }, { fileName: "asc" }],
    include: { profile: { select: { name: true } } },
  });
  const groups = new Map<string, GeneratedMockupGroup>();
  for (const r of rows) {
    const g = groups.get(r.profileId) ?? { profileId: r.profileId, profileName: r.profile.name, items: [] };
    g.items.push({ id: r.id, fileName: r.fileName, designNumber: r.designNumber, inListing: r.selected });
    groups.set(r.profileId, g);
  }
  return [...groups.values()];
}
