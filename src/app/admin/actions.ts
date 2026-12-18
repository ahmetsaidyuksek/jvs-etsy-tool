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
        "Admin setup is incomplete. Set ADMIN_PASSWORD (at least 12 characters) and SESSION_SECRET (at least 32 characters).",
    };
  }
  const password = formData.get("password");
  if (typeof password !== "string" || !checkAdminPassword(password)) {
    failures = Math.min(failures + 1, 8);
    await new Promise((r) => setTimeout(r, 1000 + failures * 500));
    return { error: "Incorrect password." };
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
  if (!(await isAdminAuthed())) return { value: null, error: "You are not signed in." };
  const model = await getModel(modelName);
  if (!model || !model.fields.some((f) => f.name === field)) {
    return { value: null, error: "Field not found." };
  }
  const row = await getRow(model, id);
  if (!row) return { value: null, error: "Record not found." };
  if (!isSensitiveField(field, row)) {
    return { value: null, error: "This field is not masked." };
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
  if (!(await isAdminAuthed())) return { error: "Your session has expired." };
  const model = await getModel(modelName);
  if (!model || !model.pk) return { error: "Table not found or editing is disabled." };
  try {
    const current = await getRow(model, id);
    if (!current) return { error: "Record not found." };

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
    const count = Object.keys(data).length;
    if (count === 0) return { ok: "No changes." };
    await updateRow(model, id, data);
    return { ok: `Saved changes to ${count} field${count === 1 ? "" : "s"}.` };
  } catch (e) {
    return { error: describePrismaError(e) };
  }
}

export async function deleteRowAction(
  modelName: string,
  id: string,
): Promise<AdminFormState> {
  if (!(await isAdminAuthed())) return { error: "Your session has expired." };
  const model = await getModel(modelName);
  if (!model || !model.pk) return { error: "Table not found or deletion is disabled." };
  try {
    await deleteRow(model, id);
    return { ok: "Deleted." };
  } catch (e) {
    return { error: describePrismaError(e) };
  }
}

/** Drive'a hemen yedekle (admin cerezi dogrulanir; cron ile ayni mantik). */
export async function backupNowAction(): Promise<AdminFormState> {
  if (!(await isAdminAuthed())) return { error: "Your session has expired." };
  const { runDriveBackup } = await import("@/lib/backup/service");
  const r = await runDriveBackup("manual");
  if (!r.ok) return { error: r.message };
  return { ok: `Uploaded backup ${r.fileName} (${r.rows} row${r.rows === 1 ? "" : "s"}). Moved ${r.trashed} old backup${r.trashed === 1 ? "" : "s"} to the trash.` };
}
