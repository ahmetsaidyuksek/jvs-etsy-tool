import "server-only";
import { prisma } from "@/lib/db";
import { renameFile } from "@/lib/drive";
import { refreshSku } from "@/lib/uploads/designs";
import { designFileName, extensionOf, type DesignRole } from "@/lib/uploads/naming";
import { defineSyncKind, SyncOpError } from "../define";
import { applyFileOps, moveBackTo } from "./file-ops";
import { assertDriveConnected, lookupFiles } from "./files-lookup";
import { planTrackedFiles } from "./files-plan";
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
      files: { where: { driveFileId: { not: null }, status: { in: ["uploaded", "failed"] } }, include: { design: { select: { number: true } } } },
    },
  });
  if (sc && skus.length === 0) throw new SyncOpError("Kapsam bulunamadı.");
  const files = skus.flatMap((s) =>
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
  return planTrackedFiles({ kind: "designs", title: "Tasarım dosyaları", files, remote });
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
    const res = await applyFileOps(items, {
      missing: async (id) => {
        const f = await load(id);
        await prisma.skuFile.updateMany({ where: { id: f.id, status: "uploaded" }, data: { status: "failed" } });
      },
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
    return res;
  },
});
