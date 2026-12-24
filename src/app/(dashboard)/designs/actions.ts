"use server";

import { DESIGN_ROLES } from "@/lib/design-roles";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { HASH_RE, type KnownDuplicate } from "@/lib/uploads/checks/duplicates";
import { requestOrigin, verifiedOrigin } from "@/lib/uploads/origin";
import { completeReplace, prepareDesignFile, type PreparedDesignFile } from "@/lib/uploads/sku-edit";
import { UploadError, addDesigns, completeFile, failFile, findDuplicateHashes, prepareUpload, retryFile } from "@/lib/uploads/service";
import {
  MAX_FILE_BYTES,
  UPLOAD_MIME_TYPES,
  addDesignsSchema,
  prepareUploadSchema,
  type AddDesignsInput,
  type PrepareUploadInput,
  type PrepareUploadResult,
  type PreparedSku,
} from "@/lib/uploads/types";

export type UploadActionResult<T = undefined> = ({ ok: true } & (T extends undefined ? object : { data: T })) | { ok: false; error: string };

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof UploadError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: fallback };
}

export async function prepareUploadAction(input: PrepareUploadInput): Promise<UploadActionResult<PrepareUploadResult>> {
  await requireOwnerWorkspaceSession();
  const parsed = prepareUploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid value." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    const data = await prepareUpload(parsed.data, o.origin);
    const okSkus = data.skus.filter((s) => s.skuId);
    const files = okSkus.reduce((n, s) => n + s.designs.reduce((m, d) => m + d.files.length, 0), 0);
    const failedSkus = data.skus.length - okSkus.length;
    await logActivity({
      action: "upload.designs",
      entityType: "sku",
      entityId: okSkus.length === 1 ? okSkus[0].skuId : null,
      label: `Prepared ${files} design file${files === 1 ? "" : "s"} for upload across ${okSkus.length} SKU${okSkus.length === 1 ? "" : "s"}`,
      details: { skus: okSkus.length, files, failed: failedSkus, sectionId: okSkus.length === 1 ? okSkus[0].sectionId : null },
      level: failedSkus > 0 ? "warn" : "info",
    });
    revalidatePath("/sections");
    revalidatePath("/designs", "layout");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not prepare the upload.");
  }
}

/** Var olan SKU'ya yeni tasarımlar ekler (N+1...). */
export async function prepareAddDesignsAction(input: AddDesignsInput): Promise<UploadActionResult<{ sku: PreparedSku }>> {
  await requireOwnerWorkspaceSession();
  const parsed = addDesignsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid value." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    const data = await addDesigns(parsed.data, o.origin);
    await logActivity({
      action: "upload.designs",
      entityType: "sku",
      entityId: data.sku.skuId,
      label: `Added design${data.sku.code ? ` for ${data.sku.code}` : ""}`,
      details: { skus: 1, designs: data.sku.designs.length, files: data.sku.designs.reduce((m, d) => m + d.files.length, 0), sectionId: data.sku.sectionId, code: data.sku.code },
    });
    revalidatePath("/sections", "layout");
    revalidatePath("/new-product");
    revalidatePath("/designs", "layout");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not add designs.");
  }
}

const idSchema = z.string().min(1).max(64);
const driveIdSchema = z.string().regex(/^[A-Za-z0-9_-]{10,200}$/, "Invalid Drive ID.");

export async function completeFileAction(input: { skuFileId: string; driveFileId: string; contentHash?: string | null }): Promise<UploadActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ skuFileId: idSchema, driveFileId: driveIdSchema, contentHash: z.string().regex(HASH_RE).nullish() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid value." };
  try {
    await completeFile(parsed.data.skuFileId, parsed.data.driveFileId, parsed.data.contentHash);
    return { ok: true };
  } catch (err) {
    return fail(err, "Could not verify the file.");
  }
}

export async function failFileAction(skuFileId: string, message?: string): Promise<UploadActionResult> {
  await requireOwnerWorkspaceSession();
  void message; // Mesaj yalnızca istemcide gösterilir; veritabanında saklanmaz.
  const parsed = idSchema.safeParse(skuFileId);
  if (!parsed.success) return { ok: false, error: "Invalid value." };
  try {
    await failFile(parsed.data);
    return { ok: true };
  } catch (err) {
    return fail(err, "Could not save the status.");
  }
}

export async function retryFileAction(skuFileId: string): Promise<UploadActionResult<{ uploadUrl: string }>> {
  await requireOwnerWorkspaceSession();
  const parsed = idSchema.safeParse(skuFileId);
  if (!parsed.success) return { ok: false, error: "Invalid value." };
  const origin = await requestOrigin();
  if (!origin) return { ok: false, error: "Could not determine the request origin." };
  try {
    const data = await retryFile(parsed.data, origin);
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not start the retry.");
  }
}

/** Yükleme öncesi: bu SHA-256 özetlerine sahip dosyalar daha önce yüklenmiş mi? */
export async function findDuplicateHashesAction(hashes: string[]): Promise<UploadActionResult<{ matches: KnownDuplicate[] }>> {
  await requireOwnerWorkspaceSession();
  const parsed = z.array(z.string().regex(HASH_RE)).max(1000).safeParse(hashes);
  if (!parsed.success) return { ok: false, error: "Invalid value." };
  try {
    const matches = await findDuplicateHashes([...new Set(parsed.data)]);
    return { ok: true, data: { matches } };
  } catch (err) {
    return fail(err, "Could not check for duplicates.");
  }
}

const replaceSchema = z.object({
  designId: idSchema,
  role: z.enum(DESIGN_ROLES),
  mode: z.enum(["replace", "add"]),
  mimeType: z.enum(UPLOAD_MIME_TYPES),
  size: z.number().int().min(1, "Cannot upload an empty file").max(MAX_FILE_BYTES, "The file exceeds the 100 MB limit"),
  origin: z.string().min(1).max(300),
});

/** SKU düzenleme: tasarımın bir dosyasını değiştirmek / arka-kol eklemek için Drive yükleme oturumu açar. */
export async function prepareDesignFileAction(input: z.input<typeof replaceSchema>): Promise<UploadActionResult<PreparedDesignFile>> {
  await requireOwnerWorkspaceSession();
  const parsed = replaceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid value." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    const data = await prepareDesignFile({ ...parsed.data, origin: o.origin });
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not prepare the upload.");
  }
}

/** Değiştirme yüklemesini tamamlar: kayıt güncellenir, eski Drive dosyası çöpe taşınır. */
export async function completeReplaceAction(input: {
  skuFileId: string;
  driveFileId: string;
  contentHash?: string | null;
  originalName?: string | null;
}): Promise<UploadActionResult<{ warning: string | null }>> {
  await requireOwnerWorkspaceSession();
  const parsed = z
    .object({ skuFileId: idSchema, driveFileId: driveIdSchema, contentHash: z.string().regex(HASH_RE).nullish(), originalName: z.string().max(255).nullish() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid value." };
  try {
    const r = await completeReplace(parsed.data);
    revalidatePath("/sections", "layout");
    revalidatePath("/new-product");
    revalidatePath("/designs", "layout");
    return { ok: true, data: { warning: r.warnings.length ? r.warnings.join(" · ") : null } };
  } catch (err) {
    return fail(err, "Could not replace the file.");
  }
}
