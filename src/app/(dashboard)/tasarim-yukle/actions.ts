"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { UploadError, addDesigns, completeFile, failFile, prepareUpload, retryFile } from "@/lib/uploads/service";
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

/** Isteğin gerçek kaynağı: tarayıcı POST'unun Origin başlığı, yoksa host/proto. */
async function requestOrigin(): Promise<string | null> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin && origin !== "null") {
    try {
      return new URL(origin).origin;
    } catch {
      // Host'tan türetilir.
    }
  }
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? (/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/** İstemcinin bildirdiği origin gerçek istek kaynağıyla eşleşmeli. */
async function verifiedOrigin(claimedRaw: string): Promise<{ ok: true; origin: string } | { ok: false; error: string }> {
  const origin = await requestOrigin();
  if (!origin) return { ok: false, error: "İstek kaynağı belirlenemedi." };
  let claimed: string;
  try {
    claimed = new URL(claimedRaw).origin;
  } catch {
    return { ok: false, error: "Geçersiz istek kaynağı." };
  }
  if (claimed !== origin) return { ok: false, error: "İstek kaynağı eşleşmiyor." };
  return { ok: true, origin };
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

export async function completeFileAction(input: { skuFileId: string; driveFileId: string }): Promise<UploadActionResult> {
  await requireSession();
  const parsed = z.object({ skuFileId: idSchema, driveFileId: driveIdSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  try {
    await completeFile(parsed.data.skuFileId, parsed.data.driveFileId);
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
