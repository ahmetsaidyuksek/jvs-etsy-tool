import "server-only";
import { prisma } from "@/lib/db";
import { cleanDesignName } from "@/lib/profiles/build-listing";
import { getDriveRoot } from "@/lib/settings";
import { DriveError, listImages, listSubfolders } from "./client";
import { inkToneFromFileName, inkToneFromFolderName } from "./parse";

export type NicheSyncCounts = { created: number; updated: number; deactivated: number };
export type DesignSyncCounts = { created: number; updated: number; removed: number; missing: number; total: number };
export type SyncAllResult = {
  niches: NicheSyncCounts;
  designs: DesignSyncCounts;
  /** Senkronize edilemeyen nislerin hatalari */
  errors: { nicheName: string; message: string }[];
};

const chunk = <T>(arr: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

/** Kok klasorun dogrudan alt klasorlerini nis olarak esitler. */
export async function syncNiches(): Promise<NicheSyncCounts> {
  const root = await getDriveRoot();
  if (!root) throw new DriveError("Önce Ayarlar'dan Drive kök klasörünü kaydedin.");
  const folders = await listSubfolders(root.id);
  const existing = await prisma.niche.findMany();
  const byFolder = new Map(existing.map((n) => [n.driveFolderId, n]));
  const counts: NicheSyncCounts = { created: 0, updated: 0, deactivated: 0 };

  for (const f of folders) {
    const n = byFolder.get(f.id);
    if (!n) {
      await prisma.niche.create({ data: { name: f.name, driveFolderId: f.id } });
      counts.created++;
    } else if (n.name !== f.name || !n.isActive) {
      await prisma.niche.update({ where: { id: n.id }, data: { name: f.name, isActive: true } });
      counts.updated++;
    }
  }
  const present = new Set(folders.map((f) => f.id));
  const gone = existing.filter((n) => n.isActive && !present.has(n.driveFolderId));
  if (gone.length > 0) {
    await prisma.niche.updateMany({ where: { id: { in: gone.map((n) => n.id) } }, data: { isActive: false } });
    counts.deactivated = gone.length;
  }
  return counts;
}

type FoundFile = { id: string; name: string; mimeType: string; modifiedTime: string | null; folderTone: "light" | "dark" | null };

/** Bir nisin tasarimlarini Drive klasoruyle esitler. */
export async function syncDesigns(nicheId: string): Promise<DesignSyncCounts> {
  const niche = await prisma.niche.findUnique({ where: { id: nicheId } });
  if (!niche) throw new Error("Niş bulunamadı.");

  // 1) Drive'dan tum listeyi once topla; hata olursa veritabanina dokunulmaz.
  const found = new Map<string, FoundFile>();
  for (const img of await listImages(niche.driveFolderId)) {
    found.set(img.id, { ...img, folderTone: null });
  }
  for (const sub of await listSubfolders(niche.driveFolderId)) {
    const tone = inkToneFromFolderName(sub.name);
    if (!tone) continue;
    for (const img of await listImages(sub.id)) {
      found.set(img.id, { ...img, folderTone: tone });
    }
  }

  const counts: DesignSyncCounts = { created: 0, updated: 0, removed: 0, missing: 0, total: found.size };
  const ids = [...found.keys()];

  // 2) Var olanlari (baska nisten tasinmis olanlar dahil) bul.
  const existingById = new Map<string, Awaited<ReturnType<typeof prisma.design.findMany>>[number]>();
  for (const part of chunk(ids, 500)) {
    const rows = await prisma.design.findMany({ where: { driveFileId: { in: part } } });
    for (const r of rows) existingById.set(r.driveFileId, r);
  }

  const toCreate: {
    nicheId: string;
    driveFileId: string;
    fileName: string;
    displayName: string;
    mimeType: string;
    driveModifiedAt: Date | null;
    inkTone: string;
  }[] = [];

  for (const f of found.values()) {
    const modified = f.modifiedTime ? new Date(f.modifiedTime) : null;
    const row = existingById.get(f.id);
    if (!row) {
      toCreate.push({
        nicheId,
        driveFileId: f.id,
        fileName: f.name,
        displayName: cleanDesignName(f.name) || f.name,
        mimeType: f.mimeType,
        driveModifiedAt: modified,
        inkTone: f.folderTone ?? inkToneFromFileName(f.name),
      });
      continue;
    }
    const data: Record<string, unknown> = {};
    if (row.nicheId !== nicheId) data.nicheId = nicheId;
    if (row.fileName !== f.name) data.fileName = f.name;
    if (row.mimeType !== f.mimeType) data.mimeType = f.mimeType;
    if ((row.driveModifiedAt?.getTime() ?? null) !== (modified?.getTime() ?? null)) data.driveModifiedAt = modified;
    if (row.isMissing) data.isMissing = false;
    // Kullanicinin elle verdigi ton, yalnizca dosya acik/koyu alt klasore tasindiysa ezilir.
    if (f.folderTone && row.inkTone !== f.folderTone) data.inkTone = f.folderTone;
    if (Object.keys(data).length > 0) {
      await prisma.design.update({ where: { id: row.id }, data });
      counts.updated++;
    }
  }
  for (const part of chunk(toCreate, 100)) {
    await prisma.design.createMany({ data: part });
  }
  counts.created = toCreate.length;

  // 3) Drive'da artik olmayanlar: ilan baglantisi yoksa sil, varsa "eksik" isaretle.
  const stale = await prisma.design.findMany({
    where: { nicheId, driveFileId: { notIn: ids } },
    select: { id: true, isMissing: true, _count: { select: { listings: true } } },
  });
  const deletable = stale.filter((d) => d._count.listings === 0).map((d) => d.id);
  const keep = stale.filter((d) => d._count.listings > 0);
  if (deletable.length > 0) {
    await prisma.design.deleteMany({ where: { id: { in: deletable } } });
    counts.removed = deletable.length;
  }
  const newlyMissing = keep.filter((d) => !d.isMissing).map((d) => d.id);
  if (newlyMissing.length > 0) {
    await prisma.design.updateMany({ where: { id: { in: newlyMissing } }, data: { isMissing: true } });
  }
  counts.missing = keep.length;

  await prisma.niche.update({ where: { id: nicheId }, data: { lastSyncedAt: new Date() } });
  return counts;
}

/** Once nisler, sonra her aktif nisin tasarimlari (sirayla). */
export async function syncAll(): Promise<SyncAllResult> {
  const niches = await syncNiches();
  const active = await prisma.niche.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
  const designs: DesignSyncCounts = { created: 0, updated: 0, removed: 0, missing: 0, total: 0 };
  const errors: SyncAllResult["errors"] = [];
  for (const n of active) {
    try {
      const c = await syncDesigns(n.id);
      designs.created += c.created;
      designs.updated += c.updated;
      designs.removed += c.removed;
      designs.missing += c.missing;
      designs.total += c.total;
    } catch (err) {
      errors.push({ nicheName: n.name, message: err instanceof Error ? err.message.slice(0, 200) : "Bilinmeyen hata" });
    }
  }
  return { niches, designs, errors };
}
