"use server";

import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DriveError, createResumableUpload, ensureFolderPath, getConnectionInfo } from "@/lib/drive";
import { listSkuCards } from "@/lib/repositories/skus";
import { ensureSkuFolder } from "@/lib/sections/service";
import { verifiedOrigin } from "@/lib/uploads/origin";
import { VECTOR_FOLDER, VECTOR_MIME } from "@/lib/vector/filenames";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type VectorSkuOption = {
  id: string;
  code: string;
  files: { id: string; label: string; fileName: string }[];
};

const id64 = z.string().trim().min(1).max(64);

/** Bolumdeki SKU'lar ve yuklenmis tasarim dosyalari (yalnizca okuma). */
export async function listVectorSkusAction(sectionId: string): Promise<Result<VectorSkuOption[]>> {
  await requireSession();
  const parsed = id64.safeParse(sectionId);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const cards = await listSkuCards(parsed.data);
    const data = cards
      .map((c) => ({
        id: c.id,
        code: c.code,
        files: c.designs.flatMap((d) =>
          d.files.filter((f) => f.status === "uploaded").map((f) => ({ id: f.id, label: `${d.number} · ${f.role}`, fileName: f.fileName })),
        ),
      }))
      .filter((c) => c.files.length > 0);
    return { ok: true, data };
  } catch {
    return { ok: false, error: "SKU listesi alınamadı." };
  }
}

const prepareSchema = z.object({
  skuId: id64,
  origin: z.string().max(200),
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        ext: z.enum(["svg", "pdf", "png"]),
        size: z.number().int().positive().max(60 * 1024 * 1024),
      }),
    )
    .min(1)
    .max(3),
});

export type VectorUploadSlot = { name: string; ext: "svg" | "pdf" | "png"; uploadUrl: string };

/**
 * SKU klasoru altindaki "Vektör" alt klasorunde yukleme oturumlari acar (tarayici baytlari dogrudan Drive'a PUT eder).
 * Mevcut tasarim dosyalarina dokunulmaz; yalnizca yeni dosyalar eklenir.
 */
export async function prepareVectorUploadAction(input: z.input<typeof prepareSchema>): Promise<Result<VectorUploadSlot[]>> {
  await requireSession();
  const parsed = prepareSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    if (!(await getConnectionInfo())) return { ok: false, error: "Google Drive bağlı değil. Ayarlar'dan bağlanın." };
    const sku = await prisma.sku.findUnique({ where: { id: parsed.data.skuId }, select: { id: true, code: true } });
    if (!sku) return { ok: false, error: "SKU bulunamadı." };
    const skuFolder = await ensureSkuFolder(sku.id);
    const folder = await ensureFolderPath(skuFolder.driveFolderId, VECTOR_FOLDER);
    const slots: VectorUploadSlot[] = [];
    for (const f of parsed.data.files) {
      if (!/_vector(_[A-Za-z0-9-]+)?\.(svg|pdf|png)$/.test(f.name)) return { ok: false, error: "Geçersiz dosya adı." };
      const mime = VECTOR_MIME[f.ext];
      const { uploadUrl } = await createResumableUpload({ name: f.name, parentId: folder.id, mimeType: mime, size: f.size, origin: o.origin, allowedMimeTypes: Object.values(VECTOR_MIME) });
      slots.push({ name: f.name, ext: f.ext, uploadUrl });
    }
    await logActivity({
      action: "upload.vector",
      entityType: "sku",
      entityId: sku.id,
      label: `${sku.code}: vektör dosyaları Drive'a yüklendi (${parsed.data.files.length})`,
      details: { files: parsed.data.files.map((f) => f.name).join(", ") },
    });
    return { ok: true, data: slots };
  } catch (err) {
    if (err instanceof DriveError) return { ok: false, error: err.message.slice(0, 300) };
    return { ok: false, error: "Yükleme hazırlanamadı." };
  }
}
