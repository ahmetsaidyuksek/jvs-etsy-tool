"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { HASH_RE, type KnownDuplicate } from "@/lib/uploads/checks/duplicates";
import { requestOrigin, verifiedOrigin } from "@/lib/uploads/origin";
import { UploadError, addDesigns, completeFile, failFile, findDuplicateHashes, prepareUpload, retryFile } from "@/lib/uploads/service";
import {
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
  await requireSession();
  const parsed = prepareUploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    const data = await prepareUpload(parsed.data, o.origin);
    revalidatePath("/bolumler");
    revalidatePath("/tasarim-yukle");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Yükleme hazırlanamadı.");
  }
}

/** Var olan SKU'ya yeni tasarımlar ekler (N+1...). */
export async function prepareAddDesignsAction(input: AddDesignsInput): Promise<UploadActionResult<{ sku: PreparedSku }>> {
  await requireSession();
  const parsed = addDesignsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    const data = await addDesigns(parsed.data, o.origin);
    revalidatePath("/bolumler", "layout");
    revalidatePath("/mockup");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Tasarımlar eklenemedi.");
  }
}

const idSchema = z.string().min(1).max(64);
const driveIdSchema = z.string().regex(/^[A-Za-z0-9_-]{10,200}$/, "Geçersiz Drive kimliği.");

export async function completeFileAction(input: { skuFileId: string; driveFileId: string; contentHash?: string | null }): Promise<UploadActionResult> {
  await requireSession();
  const parsed = z.object({ skuFileId: idSchema, driveFileId: driveIdSchema, contentHash: z.string().regex(HASH_RE).nullish() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  try {
    await completeFile(parsed.data.skuFileId, parsed.data.driveFileId, parsed.data.contentHash);
    return { ok: true };
  } catch (err) {
    return fail(err, "Dosya doğrulanamadı.");
  }
}

export async function failFileAction(skuFileId: string, message?: string): Promise<UploadActionResult> {
  await requireSession();
  void message; // Mesaj yalnızca istemcide gösterilir; veritabanında saklanmaz.
  const parsed = idSchema.safeParse(skuFileId);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    await failFile(parsed.data);
    return { ok: true };
  } catch (err) {
    return fail(err, "Durum kaydedilemedi.");
  }
}

export async function retryFileAction(skuFileId: string): Promise<UploadActionResult<{ uploadUrl: string }>> {
  await requireSession();
  const parsed = idSchema.safeParse(skuFileId);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  const origin = await requestOrigin();
  if (!origin) return { ok: false, error: "İstek kaynağı belirlenemedi." };
  try {
    const data = await retryFile(parsed.data, origin);
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Yeniden deneme başlatılamadı.");
  }
}

/** Yükleme öncesi: bu SHA-256 özetlerine sahip dosyalar daha önce yüklenmiş mi? */
export async function findDuplicateHashesAction(hashes: string[]): Promise<UploadActionResult<{ matches: KnownDuplicate[] }>> {
  await requireSession();
  const parsed = z.array(z.string().regex(HASH_RE)).max(1000).safeParse(hashes);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const matches = await findDuplicateHashes([...new Set(parsed.data)]);
    return { ok: true, data: { matches } };
  } catch (err) {
    return fail(err, "Tekrar kontrolü yapılamadı.");
  }
}
