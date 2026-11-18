import "server-only";
import { prisma } from "@/lib/db";
import { DriveError, ensureFolderPath, ensureRootFolder, getConnectionInfo, getFile, renameFile, ROOT_FOLDER_NAME } from "@/lib/drive";
import { ensureProfileFolder, profileFolderName } from "@/lib/profile-media/service";
import { ensureSectionFolder } from "@/lib/sections/service";
import { defineSyncKind, SyncOpError } from "../define";
import type { SyncResult } from "../types";
import { planDriveFolders, type DriveFolderEntry, type DriveRemoteState } from "./drive-folders-plan";

const CONCURRENCY = 6;

async function lookup(folderIds: string[]): Promise<Record<string, DriveRemoteState>> {
  const out: Record<string, DriveRemoteState> = {};
  const queue = [...new Set(folderIds)];
  async function worker() {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try {
        const f = await getFile(id, "id,name,trashed"); // yalnizca GET
        out[id] = { name: f.name, trashed: Boolean(f.trashed) };
      } catch (err) {
        if (err instanceof DriveError && err.status === 404) out[id] = "missing";
        else out[id] = { error: err instanceof Error ? err.message.slice(0, 100) : "hata" };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  return out;
}

async function computePlan(scope?: string) {
  const info = await getConnectionInfo();
  if (!info) throw new SyncOpError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");

  const entries: DriveFolderEntry[] = [];
  if (!scope) {
    entries.push({
      kind: "root",
      dbId: "root",
      label: info.rootFolderName ?? ROOT_FOLDER_NAME,
      folderId: info.rootFolderId,
      expectedName: info.rootFolderName ?? ROOT_FOLDER_NAME,
      required: true,
    });
  }
  const sections = await prisma.section.findMany({
    where: scope ? { id: scope } : undefined,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { skus: { orderBy: { number: "asc" }, select: { id: true, code: true, driveFolderId: true } } },
  });
  if (scope && sections.length === 0) throw new SyncOpError("Bölüm bulunamadı.");
  for (const s of sections) {
    entries.push({ kind: "section", dbId: s.id, label: s.name, folderId: s.driveFolderId, expectedName: s.name.trim(), required: true });
  }
  if (!scope) {
    const profiles = await prisma.listingProfile.findMany({ select: { id: true, name: true, driveFolderId: true }, orderBy: { name: "asc" } });
    for (const p of profiles) {
      entries.push({ kind: "profile", dbId: p.id, label: p.name, folderId: p.driveFolderId, expectedName: profileFolderName(p.name), required: false });
    }
  }
  for (const s of sections) {
    for (const k of s.skus) {
      entries.push({ kind: "sku", dbId: k.id, label: k.code, folderId: k.driveFolderId, expectedName: k.code, required: false });
    }
  }
  const remote = await lookup(entries.flatMap((e) => (e.folderId ? [e.folderId] : [])));
  return planDriveFolders({ entries, remote });
}

async function applyOne(kind: string, dbId: string, action: string): Promise<void> {
  if (kind === "root") {
    await ensureRootFolder(); // yoksa/copteyse yeni kok olusturur ve baglanti kaydina yazar
    return;
  }
  if (kind === "section") {
    if (action === "rename") {
      const s = await prisma.section.findUnique({ where: { id: dbId } });
      if (!s?.driveFolderId) throw new Error("Bölümün Drive klasörü yok.");
      await renameFile(s.driveFolderId, s.name.trim());
    } else {
      await ensureSectionFolder(dbId); // kok + <ad> klasorunu bulur/olusturur, DB'ye yazar
    }
    return;
  }
  if (kind === "profile") {
    const p = await prisma.listingProfile.findUnique({ where: { id: dbId }, select: { name: true, driveFolderId: true } });
    if (!p) throw new Error("Profil bulunamadı.");
    if (action === "rename") {
      if (!p.driveFolderId) throw new Error("Profilin Drive klasörü yok.");
      await renameFile(p.driveFolderId, profileFolderName(p.name));
    } else {
      await ensureProfileFolder(dbId); // yoksa/copteyse _Profiller altinda yeniden olusturur
    }
    return;
  }
  if (kind === "sku") {
    const sku = await prisma.sku.findUnique({ where: { id: dbId }, include: { section: true } });
    if (!sku) throw new Error("SKU bulunamadı.");
    if (action === "rename") {
      if (!sku.driveFolderId) throw new Error("SKU'nun Drive klasörü yok.");
      await renameFile(sku.driveFolderId, sku.code);
      return;
    }
    const parentId = sku.section.driveFolderId ?? (await ensureSectionFolder(sku.sectionId)).driveFolderId;
    try {
      const parent = await getFile(parentId, "id,trashed");
      if (parent.trashed) throw new Error("Bölüm klasörü çöpte; önce bölüm klasörünü yeniden oluşturun.");
    } catch (err) {
      if (err instanceof DriveError && err.status === 404) throw new Error("Bölüm klasörü bulunamıyor; önce bölüm klasörünü yeniden oluşturun.");
      throw err;
    }
    const folder = await ensureFolderPath(parentId, sku.code);
    await prisma.sku.update({ where: { id: sku.id }, data: { driveFolderId: folder.id } });
    return;
  }
  throw new Error("Bilinmeyen klasör türü.");
}

const KIND_ORDER: Record<string, number> = { root: 0, section: 1, profile: 2, sku: 3 };

export const driveFoldersKind = defineSyncKind({
  plan: computePlan,
  async applyItems(_scope, items) {
    const res: SyncResult = { applied: 0, failed: [], warnings: [] };
    // Kok -> bolum -> profil -> SKU sirasi: ust klasorler once duzelir. Drive'a yalnizca olustur/yeniden adlandir yazilir (silme/cop yok).
    const ordered = [...items].sort((a, b) => (KIND_ORDER[a.payload?.kind ?? ""] ?? 9) - (KIND_ORDER[b.payload?.kind ?? ""] ?? 9));
    for (const it of ordered) {
      try {
        await applyOne(it.payload?.kind ?? "", it.payload?.dbId ?? "", it.action);
        res.applied++;
      } catch (err) {
        res.failed.push({ label: it.label, error: err instanceof Error ? err.message.slice(0, 300) : "Bilinmeyen hata" });
      }
    }
    return res;
  },
});
