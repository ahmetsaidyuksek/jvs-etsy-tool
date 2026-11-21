import "server-only";
import { prisma } from "@/lib/db";
import { renameFile } from "@/lib/drive";
import { applyNumbering, refreshSku } from "@/lib/uploads/designs";
import { designFileName, extensionOf, type DesignRole } from "@/lib/uploads/naming";
import { defineSyncKind, SyncOpError } from "../define";
import type { SyncPlanItem, SyncResult } from "../types";
import { applyFileOps, moveBackTo, opErrorMessage } from "./file-ops";
import { designDeleteNote, planDesignDeletion } from "./designs-delete-plan";
import { assertDriveConnected, lookupFiles } from "./files-lookup";
import { planTrackedFiles, type TrackedFile } from "./files-plan";
import { parseScope } from "./scope";

async function computePlan(scope?: string) {
  await assertDriveConnected();
  const sc = parseScope(scope, ["section", "sku"]);
  if (scope && !sc) throw new SyncOpError("Geçersiz kapsam.");
  const where = sc ? (sc.type === "sku" ? { id: sc.id } : { sectionId: sc.id }) : undefined;
  const skus = await prisma.sku.findMany({
    where,
    select: {
      id: true,
      code: true,
      driveFolderId: true,
      _count: { select: { listings: true } },
      designs: { orderBy: { number: "asc" }, select: { id: true, number: true, files: { select: { id: true, role: true } } } },
      files: { where: { driveFileId: { not: null }, status: { in: ["uploaded", "failed"] } }, include: { design: { select: { number: true } } } },
    },
  });
  if (sc && skus.length === 0) throw new SyncOpError("Kapsam bulunamadı.");
  const files: TrackedFile[] = skus.flatMap((s) =>
    s.files.map((f) => ({
      dbId: f.id,
      label: `${s.code}: ${f.fileName}`,
      driveFileId: f.driveFileId!,
      status: f.status,
      // Beklenen ad: naming.ts kurali (tasarim numarasi + rol + uzanti)
      expectedName: designFileName(s.code, f.design.number, f.role as DesignRole, extensionOf(f.fileName)),
      expectedParentId: s.driveFolderId,
    })),
  );
  const remote = await lookupFiles(files.map((f) => f.driveFileId));
  // Silme aciklamalari: SKU bazinda (on dosya eksikse tum tasarim / son tasarimsa SKU)
  const gone = (id: string) => {
    const r = remote[id];
    return r === "missing" || (typeof r === "object" && "trashed" in r && r.trashed);
  };
  const warnings: string[] = [];
  const byDbId = new Map(files.map((f) => [f.dbId, f]));
  for (const s of skus) {
    const missingFileIds = new Set(s.files.filter((f) => gone(f.driveFileId!)).map((f) => f.id));
    if (missingFileIds.size === 0) continue;
    const outcome = planDesignDeletion({ designs: s.designs, missingFileIds, listingCount: s._count.listings });
    for (const f of s.files) {
      if (missingFileIds.has(f.id)) byDbId.get(f.id)!.deleteNote = designDeleteNote(f.role, outcome, f.design.number);
    }
    if (outcome.keepSkuDraft) warnings.push(`${s.code}: son tasarım silinecek ama SKU'nun ilanı var; SKU silinmez, taslak kalır.`);
    else if (outcome.deleteSku) warnings.push(`${s.code}: tüm tasarımları eksik; SKU de silinecek (boşalan numara sonraki yeni SKU'ya verilir).`);
    else if (outcome.designIds.length > 0 && s._count.listings > 0) warnings.push(`${s.code}: ilanı olan SKU'nun tasarım numaraları değişecek.`);
  }
  return planTrackedFiles({ kind: "designs", title: "Tasarım dosyaları", files, remote, extraWarnings: warnings });
}

/** Bir SKU'nun onayli eksik dosyalarini siler (tek islemde), kalan tasarimlari 1..N yeniden numaralar. */
async function deleteMissingForSku(skuId: string, missingFileIds: ReadonlySet<string>): Promise<string[]> {
  const sku = await prisma.sku.findUnique({
    where: { id: skuId },
    include: {
      _count: { select: { listings: true } },
      designs: { orderBy: { number: "asc" }, include: { files: { select: { id: true, role: true, fileName: true, driveFileId: true } } } },
    },
  });
  if (!sku) return []; // zaten silinmis
  const outcome = planDesignDeletion({ designs: sku.designs, missingFileIds, listingCount: sku._count.listings });
  const warnings: string[] = [];
  const doomed = new Set(outcome.designIds);
  for (const d of sku.designs) {
    if (!doomed.has(d.id)) continue;
    for (const f of d.files) if (f.driveFileId && !missingFileIds.has(f.id)) warnings.push(`${f.fileName}: Drive'da duruyor (ön dosyası eksik tasarımın parçası); Drive'dan silinmedi.`);
  }
  await prisma.$transaction(async (tx) => {
    if (outcome.fileIds.length > 0) await tx.skuFile.deleteMany({ where: { id: { in: outcome.fileIds } } });
    if (outcome.designIds.length > 0) await tx.skuDesign.deleteMany({ where: { id: { in: outcome.designIds } } });
    if (outcome.deleteSku) await tx.sku.delete({ where: { id: skuId } });
  });
  if (outcome.deleteSku) {
    warnings.push(`${sku.code}: SKU silindi; Drive klasörü olduğu gibi bırakıldı.`);
    return warnings;
  }
  if (outcome.designIds.length > 0) {
    const remaining = sku.designs.filter((d) => !doomed.has(d.id)).map((d) => ({ ...d, files: d.files.filter((f) => !missingFileIds.has(f.id)) }));
    warnings.push(...(await applyNumbering(sku.code, remaining)));
  }
  await refreshSku(skuId);
  if (outcome.keepSkuDraft) warnings.push(`${sku.code}: ilanı olduğu için SKU silinmedi; taslak durumda.`);
  return warnings;
}

export const designsKind = defineSyncKind({
  plan: computePlan,
  async applyItems(_scope, items) {
    const touched = new Set<string>();
    const load = async (id: string) => {
      const f = await prisma.skuFile.findUnique({ where: { id }, include: { sku: true, design: true } });
      if (!f) throw new Error("Dosya kaydı bulunamadı.");
      touched.add(f.skuId);
      return f;
    };
    const others = items.filter((i) => i.payload?.ops !== "delete");
    const res = await applyFileOps(others, {
      delete: async () => undefined,
      restore: async (id) => {
        const f = await load(id);
        await prisma.skuFile.updateMany({ where: { id: f.id, status: "failed", driveFileId: { not: null } }, data: { status: "uploaded" } });
      },
      rename: async (id) => {
        const f = await load(id);
        if (!f.driveFileId) throw new Error("Drive dosyası yok.");
        const to = designFileName(f.sku.code, f.design.number, f.role as DesignRole, extensionOf(f.fileName));
        await renameFile(f.driveFileId, to);
        if (to !== f.fileName) await prisma.skuFile.update({ where: { id: f.id }, data: { fileName: to } });
      },
      move: async (id) => {
        const f = await load(id);
        if (!f.driveFileId || !f.sku.driveFolderId) throw new Error("Hedef klasör bulunamadı.");
        await moveBackTo(f.driveFileId, f.sku.driveFolderId);
      },
    });
    for (const skuId of touched) await refreshSku(skuId); // hazirlik durumunu yeniden hesapla
    // Silmeler en sona: SKU bazinda toplu (on dosya eksikse tum tasarim, son tasarimsa SKU); once diger islemler uygulanir
    // Silmeler SKU bazinda toplu yapilir (on dosya eksikse tum tasarim, son tasarimsa SKU)
    const deletes = items.filter((i) => i.payload?.ops === "delete");
    const delRes: SyncResult = { applied: 0, failed: [], warnings: [] };
    if (deletes.length > 0) {
      const rows = await prisma.skuFile.findMany({ where: { id: { in: deletes.map((i) => i.payload?.dbId ?? "") } }, select: { id: true, skuId: true } });
      const skuOf = new Map(rows.map((r) => [r.id, r.skuId]));
      const bySku = new Map<string, { ids: Set<string>; items: SyncPlanItem[] }>();
      for (const it of deletes) {
        const skuId = skuOf.get(it.payload?.dbId ?? "");
        if (!skuId) {
          delRes.applied++; // satir zaten yok
          continue;
        }
        const g = bySku.get(skuId) ?? { ids: new Set<string>(), items: [] };
        g.ids.add(it.payload!.dbId!);
        g.items.push(it);
        bySku.set(skuId, g);
      }
      for (const [skuId, g] of bySku) {
        try {
          delRes.warnings.push(...(await deleteMissingForSku(skuId, g.ids)));
          delRes.applied += g.items.length;
        } catch (err) {
          for (const it of g.items) delRes.failed.push({ label: it.label, error: opErrorMessage(err) });
        }
      }
    }
    return { applied: res.applied + delRes.applied, failed: [...delRes.failed, ...res.failed], warnings: [...delRes.warnings, ...res.warnings] };
  },
});
