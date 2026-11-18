"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { loadTaxonomyProperties } from "@/lib/etsy/load-options";
import { applyProfilePropagation, type ApplyResult } from "@/lib/profiles/propagate-service";
import type { TaxonomyPropertyOption } from "@/lib/etsy/options";
import { parseProfileRow } from "@/lib/profiles/columns";
import { MAX_PROFILE_IMPORT_ROWS, parseProfilesBuffer } from "@/lib/profiles/parse-file";
import { profileInputSchema, type ProfileInput } from "@/lib/profiles/types";
import {
  ProfileError,
  createProfile,
  deleteProfile,
  duplicateProfile,
  existingProfileNames,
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
    revalidateAll(id);
    return { ok: true, id, propagated };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Profil kaydedilemedi.") };
  }
}

export async function deleteProfileAction(id: string): Promise<SimpleResult> {
  await requireSession();
  if (!validId(id)) return { ok: false, error: "Geçersiz istek." };
  try {
    const ok = await deleteProfile(id);
    if (!ok) return { ok: false, error: "Profil bulunamadı." };
    revalidatePath("/profiles");
    revalidatePath("/listings");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Profil silinemedi.") };
  }
}

export async function duplicateProfileAction(id: string): Promise<IdResult> {
  await requireSession();
  if (!validId(id)) return { ok: false, error: "Geçersiz istek." };
  try {
    const copy = await duplicateProfile(id);
    if (!copy) return { ok: false, error: "Profil bulunamadı." };
    revalidatePath("/profiles");
    return { ok: true, id: copy.id };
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
        inputs.push(res.input);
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
