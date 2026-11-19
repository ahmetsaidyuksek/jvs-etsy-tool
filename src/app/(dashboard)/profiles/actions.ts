"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { loadTaxonomyProperties } from "@/lib/etsy/load-options";
import { copyProfile, type CopyProfileResult } from "@/lib/profile-media/copy-profile";
import { applyProfilePropagation, type ApplyResult } from "@/lib/profiles/propagate-service";
import type { TaxonomyPropertyOption } from "@/lib/etsy/options";
import { parseProfileRow, preserveAbsentColumns } from "@/lib/profiles/columns";
import { MAX_PROFILE_IMPORT_ROWS, parseProfilesBuffer } from "@/lib/profiles/parse-file";
import { profileInputSchema, type ProfileInput } from "@/lib/profiles/types";
import {
  ProfileError,
  createProfile,
  existingProfileNames,
  listProfiles,
  updateProfile,
  upsertProfilesByName,
} from "@/lib/repositories/profiles";

export type SimpleResult = { ok: true } | { ok: false; error: string };
export type IdResult = { ok: true; id: string } | { ok: false; error: string };
export type UpdateProfileResult = { ok: true; id: string; propagated?: ApplyResult } | { ok: false; error: string };

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function messageOf(err: unknown, fallback: string): string {
  if (err instanceof ProfileError) return err.message;
  return err instanceof Error && err.message ? err.message.slice(0, 300) : fallback;
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Geçersiz değerler";
}

function revalidateAll(id: string) {
  revalidatePath("/profiles");
  revalidatePath(`/profiles/${id}`);
  revalidatePath("/listings");
  revalidatePath("/bulk");
}

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 64;
}

export async function createProfileAction(input: ProfileInput): Promise<IdResult> {
  await requireSession();
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const created = await createProfile(input);
    await logActivity({ action: "edit.profile_create", entityType: "profile", entityId: created.id, label: `Profil oluşturuldu: ${parsed.data.name}` });
    revalidatePath("/profiles");
    return { ok: true, id: created.id };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Profil kaydedilemedi.") };
  }
}

/**
 * Profili kaydeder. `propagate` true ise bagli ilanlara fiyat/varyasyon ve sabit gorsel/video degisiklikleri
 * (kilitsiz gruplar) uygulanir; plan kayit sonrasi yeniden hesaplanir.
 */
export async function updateProfileAction(
  id: string,
  input: ProfileInput,
  opts: { propagate?: boolean } = {},
): Promise<UpdateProfileResult> {
  await requireSession();
  if (!validId(id)) return { ok: false, error: "Geçersiz istek." };
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const updated = await updateProfile(id, input);
    if (!updated) return { ok: false, error: "Profil bulunamadı." };
    let propagated: ApplyResult | undefined;
    if (opts.propagate === true) {
      try {
        propagated = (await applyProfilePropagation(id)) ?? undefined;
      } catch (err) {
        revalidateAll(id);
        return { ok: false, error: `Profil kaydedildi ancak ilanlar güncellenemedi: ${messageOf(err, "bilinmeyen hata")}` };
      }
    }
    await logActivity({
      action: "edit.profile_save",
      entityType: "profile",
      entityId: id,
      label: propagated ? `Profil kaydedildi, ${propagated.updated} ilana yayıldı: ${parsed.data.name}` : `Profil kaydedildi: ${parsed.data.name}`,
      details: propagated
        ? { listings: propagated.updated, skipped: propagated.lockedSkipped, failed: propagated.blocked, updated: propagated.markedDirty }
        : { propagated: false },
    });
    revalidateAll(id);
    return { ok: true, id, propagated };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Profil kaydedilemedi.") };
  }
}

export type CopyProfileActionResult = ({ ok: true } & CopyProfileResult) | { ok: false; error: string };

/**
 * Profili "<ad> (kopya)" olarak kopyalar (ilanlar kopyalanmaz). `withMedia` açıksa boş mockup'lar (baskı kutularıyla)
 * ve sabit medya satırları kopyalanır; Drive dosyaları yeni profilin klasörüne Drive'da kopyalanır.
 */
export async function copyProfileAction(id: string, withMedia: boolean): Promise<CopyProfileActionResult> {
  await requireSession();
  if (!validId(id) || typeof withMedia !== "boolean") return { ok: false, error: "Geçersiz istek." };
  try {
    const res = await copyProfile(id, { withMedia });
    if (!res) return { ok: false, error: "Profil bulunamadı." };
    await logActivity({
      action: "copy.profile",
      entityType: "profile",
      entityId: res.id,
      label: `Profil kopyalandı: ${res.name}`,
      details: { from: id, withMedia, files: res.copiedPhotos + res.copiedVideos + res.copiedMockups },
    });
    revalidatePath("/profiles");
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Profil kopyalanamadı.") };
  }
}

// --- Ice aktarma ---------------------------------------------------------------

export type ImportPreviewRow = {
  /** Dosyadaki satir numarasi (baslik = 1) */
  line: number;
  name: string;
  errors: string[];
  exists: boolean;
  summary: string;
};

export type ImportPreview =
  | {
      ok: true;
      rows: ImportPreviewRow[];
      /** Gecerli satirlarin dogrulanmis girdileri; commit icin geri gonderilir */
      inputs: ProfileInput[];
      warnings: string[];
      created: number;
      updated: number;
    }
  | { ok: false; error: string };

function countList(s: string): number {
  return s.split(/[,;]/).filter((x) => x.trim()).length;
}

/** .xlsx / .csv dosyasini okur ve dogrular; hicbir sey kaydetmez. */
export async function previewProfileImportAction(formData: FormData): Promise<ImportPreview> {
  await requireSession();
  try {
    const file = formData.get("file");
    if (!(file instanceof File)) return { ok: false, error: "Dosya seçilmedi." };
    if (file.size === 0) return { ok: false, error: "Dosya boş." };
    if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "Dosya 5 MB'den büyük olamaz." };

    const parsed = await parseProfilesBuffer(file.name, Buffer.from(await file.arrayBuffer()));
    if (!parsed.ok) return parsed;

    const results = parsed.rows.map((row) => ({ row, res: parseProfileRow(row) }));
    const existing = await existingProfileNames(results.map((r) => r.row.name.trim()).filter(Boolean));

    // Eski dosyalarda olmayan sutunlar icin mevcut profilin degerleri korunur
    const needsExisting = results.some(({ row }) => (row.absent?.length ?? 0) > 0 && existing.has(row.name.trim()));
    const byName = new Map((needsExisting ? await listProfiles() : []).map((p) => [p.name, p]));

    const seen = new Set<string>();
    const rows: ImportPreviewRow[] = [];
    const inputs: ProfileInput[] = [];
    let created = 0;
    let updated = 0;
    results.forEach(({ row, res }, i) => {
      const name = row.name.trim();
      const errors = res.ok ? [] : [...res.errors];
      if (name) {
        if (seen.has(name.toLowerCase())) errors.push("name: dosyada aynı ada sahip başka bir satır var");
        seen.add(name.toLowerCase());
      }
      const exists = existing.has(name);
      if (errors.length === 0 && res.ok) {
        inputs.push(preserveAbsentColumns(res.input, byName.get(name), row.absent));
        if (exists) updated++;
        else created++;
      }
      rows.push({
        line: i + 2,
        name,
        errors,
        exists,
        summary: `${row.price ? `$${row.price}` : "—"} · ${countList(row.sizes)} beden · ${countList(row.light_colors) + countList(row.dark_colors)} renk`,
      });
    });
    return { ok: true, rows, inputs, warnings: parsed.warnings, created, updated };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Dosya okunamadı.") };
  }
}

export async function importProfilesAction(
  inputs: ProfileInput[],
): Promise<{ ok: true; created: number; updated: number } | { ok: false; error: string }> {
  await requireSession();
  const parsed = z
    .array(profileInputSchema)
    .min(1, "İçe aktarılacak profil yok")
    .max(MAX_PROFILE_IMPORT_ROWS)
    .safeParse(inputs);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const names = parsed.data.map((p) => p.name.toLowerCase());
  if (new Set(names).size !== names.length) return { ok: false, error: "Aynı ada sahip birden fazla profil var." };
  try {
    const res = await upsertProfilesByName(inputs);
    await logActivity({
      action: "bulk.profile_import",
      entityType: "profile",
      label: `Profiller içe aktarıldı: ${res.created} yeni, ${res.updated} güncellendi`,
      details: { count: inputs.length, created: res.created, updated: res.updated },
    });
    revalidatePath("/profiles");
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: messageOf(err, "İçe aktarma başarısız.") };
  }
}

// --- Kategori ozellikleri (Etsy'den yalnizca okunur) ---------------------------------

export type TaxonomyPropertiesActionResult =
  | { ok: true; properties: TaxonomyPropertyOption[] }
  | { ok: false; error: string };

export async function loadTaxonomyPropertiesAction(taxonomyId: number): Promise<TaxonomyPropertiesActionResult> {
  await requireSession();
  const parsed = z.number().int().positive().safeParse(taxonomyId);
  if (!parsed.success) return { ok: false, error: "Geçersiz kategori." };
  return loadTaxonomyProperties(parsed.data);
}
