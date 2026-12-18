"use server";

import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DriveError, createResumableUpload, ensureFolderPath, getConnectionInfo } from "@/lib/drive";
import { listSkuCards } from "@/lib/repositories/skus";
import { ensureSkuFolder } from "@/lib/sections/service";
import { verifiedOrigin } from "@/lib/uploads/origin";
import { TRIM_FOLDER, TRIM_MIME } from "@/lib/imgtrim/filenames";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type TrimSkuOption = {
  id: string;
  code: string;
  files: { id: string; label: string; fileName: string }[];
};

const id64 = z.string().trim().min(1).max(64);

/** Bolumdeki SKU'lar ve yuklenmis tasarim dosyalari (yalnizca okuma). */
export async function listTrimSkusAction(sectionId: string): Promise<Result<TrimSkuOption[]>> {
  await requireSession();
  const parsed = id64.safeParse(sectionId);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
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
    return { ok: false, error: "Could not load the SKU list." };
  }
}

const prepareSchema = z.object({
  skuId: id64,
  origin: z.string().max(200),
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        size: z.number().int().positive().max(120 * 1024 * 1024),
      }),
    )
    .min(1)
    .max(1),
});

export type TrimUploadSlot = { name: string; uploadUrl: string };

/**
 * SKU klasoru altindaki "Kirpilmis" alt klasorunde yukleme oturumu acar (tarayici baytlari dogrudan Drive'a PUT eder).
 * Ozgun tasarim dosyasina dokunulmaz; yalnizca yeni `<ad>_kirp.png` eklenir.
 */
export async function prepareTrimUploadAction(input: z.input<typeof prepareSchema>): Promise<Result<TrimUploadSlot[]>> {
  await requireSession();
  const parsed = prepareSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    if (!(await getConnectionInfo())) return { ok: false, error: "Connect Google Drive in Settings to continue." };
    const sku = await prisma.sku.findUnique({ where: { id: parsed.data.skuId }, select: { id: true, code: true } });
    if (!sku) return { ok: false, error: "SKU not found." };
    const skuFolder = await ensureSkuFolder(sku.id);
    const folder = await ensureFolderPath(skuFolder.driveFolderId, TRIM_FOLDER);
    const slots: TrimUploadSlot[] = [];
    for (const f of parsed.data.files) {
      if (!/_kirp( \(\d+\))?\.png$/.test(f.name)) return { ok: false, error: "Invalid file name." };
      const { uploadUrl } = await createResumableUpload({ name: f.name, parentId: folder.id, mimeType: TRIM_MIME, size: f.size, origin: o.origin, allowedMimeTypes: [TRIM_MIME] });
      slots.push({ name: f.name, uploadUrl });
    }
    await logActivity({
      action: "upload.trim",
      entityType: "sku",
      entityId: sku.id,
      label: `Uploaded cropped design for ${sku.code} to Drive (${parsed.data.files[0].name})`,
      details: { files: parsed.data.files.map((f) => f.name).join(", ") },
    });
    return { ok: true, data: slots };
  } catch (err) {
    if (err instanceof DriveError) return { ok: false, error: err.message.slice(0, 300) };
    return { ok: false, error: "Could not prepare the upload." };
  }
}
