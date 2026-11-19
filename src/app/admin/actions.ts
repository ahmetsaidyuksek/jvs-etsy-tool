"use server";

import { redirect } from "next/navigation";
import {
  createAdminSession,
  deleteAdminSession,
  isAdminAuthed,
} from "@/lib/admin/guard";
import { checkAdminPassword, isAdminConfigured } from "@/lib/admin/session";
import { deleteRow, getModel, getRow, updateRow } from "@/lib/admin/data";
import {
  coerceValue,
  describePrismaError,
  initialFormValue,
  isEditable,
  isSensitiveField,
} from "@/lib/admin/fields";

export type AdminFormState = { error?: string; ok?: string } | undefined;

// Kaba kuvvet yavaslatma: ardisik basarisiz denemeler arttikca gecikme uzar (surec bazli, en iyi caba).
let failures = 0;

export async function adminLoginAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  if (!isAdminConfigured()) {
    return {
      error:
        "Admin yapılandırması eksik: ADMIN_PASSWORD (en az 12 karakter) ve SESSION_SECRET ayarlanmalı.",
    };
  }
  const password = formData.get("password");
  if (typeof password !== "string" || !checkAdminPassword(password)) {
    failures = Math.min(failures + 1, 8);
    await new Promise((r) => setTimeout(r, 1000 + failures * 500));
    return { error: "Şifre hatalı." };
  }
  failures = 0;
  await createAdminSession();
  redirect("/admin");
}

export async function adminLogoutAction(): Promise<void> {
  await deleteAdminSession();
  redirect("/admin");
}

/** Maskeli alanin degerini yalnizca acik "göster" tiklamasiyla getirir. Asla loglanmaz. */
export async function revealValueAction(
  modelName: string,
  id: string,
  field: string,
): Promise<{ value: string | null; error?: string }> {
  if (!(await isAdminAuthed())) return { value: null, error: "Oturum yok." };
  const model = await getModel(modelName);
  if (!model || !model.fields.some((f) => f.name === field)) {
    return { value: null, error: "Alan bulunamadı." };
  }
  const row = await getRow(model, id);
  if (!row) return { value: null, error: "Kayıt bulunamadı." };
  if (!isSensitiveField(field, row)) {
    return { value: null, error: "Bu alan maskeli değil." };
  }
  const v = row[field];
  return { value: v === null || v === undefined ? null : String(v) };
}

export async function updateRowAction(
  modelName: string,
  id: string,
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  if (!(await isAdminAuthed())) return { error: "Oturum süresi doldu." };
  const model = await getModel(modelName);
  if (!model || !model.pk) return { error: "Tablo bulunamadı veya düzenlenemez." };
  try {
    const current = await getRow(model, id);
    if (!current) return { error: "Kayıt bulunamadı." };

    const data: Record<string, unknown> = {};
    for (const field of model.fields) {
      if (!isEditable(field)) continue;
      const isNull = formData.get(`n:${field.name}`) === "on";
      const rawAll = formData.getAll(`f:${field.name}`);
      // Gizli alan acilmadiysa form onu gondermez: dokunma.
      if (!isNull && rawAll.length === 0) continue;
      const raw = rawAll.length ? String(rawAll[rawAll.length - 1]) : "";
      const init = initialFormValue(field, current[field.name]);
      if (isNull ? init.isNull : !init.isNull && init.text === raw) continue; // degismedi
      const r = coerceValue(field, raw, isNull);
      if (!r.ok) return { error: r.error };
      data[field.name] = r.value;
    }
    if (Object.keys(data).length === 0) return { ok: "Değişiklik yok." };
    await updateRow(model, id, data);
    return { ok: `Kaydedildi (${Object.keys(data).length} alan).` };
  } catch (e) {
    return { error: describePrismaError(e) };
  }
}

export async function deleteRowAction(
  modelName: string,
  id: string,
): Promise<AdminFormState> {
  if (!(await isAdminAuthed())) return { error: "Oturum süresi doldu." };
  const model = await getModel(modelName);
  if (!model || !model.pk) return { error: "Tablo bulunamadı veya silinemez." };
  try {
    await deleteRow(model, id);
    return { ok: "Silindi." };
  } catch (e) {
    return { error: describePrismaError(e) };
  }
}

/** Drive'a hemen yedekle (admin cerezi dogrulanir; cron ile ayni mantik). */
export async function backupNowAction(): Promise<AdminFormState> {
  if (!(await isAdminAuthed())) return { error: "Oturum süresi doldu." };
  const { runDriveBackup } = await import("@/lib/backup/service");
  const r = await runDriveBackup("manual");
  if (!r.ok) return { error: r.message };
  return { ok: `Yedek yüklendi: ${r.fileName} (${r.rows} satır, ${r.trashed} eski yedek çöpe taşındı).` };
}
