"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { deleteConnection, getEtsy } from "@/lib/etsy";
import { WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { DriveError, getFolder, isDriveConfigured } from "@/lib/drive/client";
import { parseFolderId } from "@/lib/drive/parse";
import { getDriveRoot, resetFeeConfig, saveDriveRoot, saveFeeConfig, saveListingDefaults } from "@/lib/settings";
import { importListingsFromEtsy } from "@/lib/sync/listings";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  const message = err instanceof Error && err.message ? err.message : fallback;
  return { ok: false, error: message.slice(0, 300) };
}

export async function disconnectAction(): Promise<ActionResult> {
  await requireSession();
  try {
    await deleteConnection();
    revalidatePath("/settings");
    return { ok: true };
  } catch (err) {
    return fail(err, "Bağlantı kesilemedi.");
  }
}

export async function testConnectionAction(): Promise<ActionResult<{ userId: number; shopId: number | null }>> {
  await requireSession();
  try {
    const me = await (await getEtsy()).getMe();
    return { ok: true, data: { userId: me.user_id, shopId: me.shop_id ?? null } };
  } catch (err) {
    return fail(err, "Bağlantı testi başarısız.");
  }
}

const numericId = z.string().regex(/^\d+$/, "Geçersiz kimlik");

const defaultsSchema = z.object({
  shippingProfileId: numericId.nullable(),
  returnPolicyId: numericId.nullable(),
  readinessStateId: numericId.nullable(),
  productionPartnerIds: z.array(numericId).max(20),
  taxonomyId: z.number().int().positive().nullable(),
  whoMade: z.enum(WHO_MADE),
  whenMade: z.enum(WHEN_MADE),
});
export type DefaultsInput = z.input<typeof defaultsSchema>;

export async function saveDefaultsAction(input: DefaultsInput): Promise<ActionResult> {
  await requireSession();
  const parsed = defaultsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değerler." };
  }
  try {
    await saveListingDefaults(parsed.data);
    revalidatePath("/settings");
    return { ok: true };
  } catch (err) {
    return fail(err, "Ayarlar kaydedilemedi.");
  }
}

export async function importListingsAction(): Promise<ActionResult<{ created: number; updated: number }>> {
  await requireSession();
  try {
    const data = await importListingsFromEtsy({ states: ["active", "draft", "inactive"] });
    revalidatePath("/listings");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "İçe aktarma başarısız.");
  }
}

const feeSchema = z.object({
  listingFee: z.number("Listeleme ücreti sayı olmalı").min(0).max(100),
  transactionPct: z.number("İşlem ücreti sayı olmalı").min(0).max(50),
  paymentPct: z.number("Ödeme oranı sayı olmalı").min(0).max(50),
  paymentFixed: z.number("Sabit ücret sayı olmalı").min(0).max(100),
  offsiteAdsPct: z.number("Offsite Ads oranı sayı olmalı").min(0).max(50),
});
export type FeeInput = z.input<typeof feeSchema>;

export async function saveFeeConfigAction(input: FeeInput): Promise<ActionResult> {
  await requireSession();
  const parsed = feeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değerler." };
  }
  const v = parsed.data;
  try {
    await saveFeeConfig({
      listingFeeCents: Math.round(v.listingFee * 100),
      transactionRate: Math.round(v.transactionPct * 1000) / 100000,
      paymentRate: Math.round(v.paymentPct * 1000) / 100000,
      paymentFixedCents: Math.round(v.paymentFixed * 100),
      offsiteAdsRate: Math.round(v.offsiteAdsPct * 1000) / 100000,
    });
    revalidatePath("/settings");
    revalidatePath("/profiles");
    return { ok: true };
  } catch (err) {
    return fail(err, "Ücret ayarları kaydedilemedi.");
  }
}

export async function resetFeeConfigAction(): Promise<ActionResult> {
  await requireSession();
  try {
    await resetFeeConfig();
    revalidatePath("/settings");
    revalidatePath("/profiles");
    return { ok: true };
  } catch (err) {
    return fail(err, "Ücret ayarları sıfırlanamadı.");
  }
}

// --- Google Drive ----------------------------------------------------------------

const rootSchema = z.string().trim().min(1, "Klasör bağlantısı veya kimliği girin").max(500);

export async function saveDriveRootAction(input: string): Promise<ActionResult<{ name: string }>> {
  await requireSession();
  const parsed = rootSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  const id = parseFolderId(parsed.data);
  if (!id) return { ok: false, error: "Geçerli bir Drive klasör bağlantısı veya kimliği girin." };
  if (!isDriveConfigured()) return { ok: false, error: "Google Drive yapılandırılmamış." };
  try {
    const folder = await getFolder(id);
    await saveDriveRoot(folder.id, folder.name);
    revalidatePath("/settings");
    return { ok: true, data: { name: folder.name } };
  } catch (err) {
    if (err instanceof DriveError) return { ok: false, error: err.message };
    return fail(err, "Klasör kaydedilemedi.");
  }
}

export async function testDriveAction(): Promise<ActionResult<{ name: string }>> {
  await requireSession();
  if (!isDriveConfigured()) return { ok: false, error: "Google Drive yapılandırılmamış." };
  try {
    const root = await getDriveRoot();
    if (!root) return { ok: false, error: "Önce kök klasörü kaydedin." };
    const folder = await getFolder(root.id);
    await saveDriveRoot(folder.id, folder.name);
    revalidatePath("/settings");
    return { ok: true, data: { name: folder.name } };
  } catch (err) {
    if (err instanceof DriveError) return { ok: false, error: err.message };
    return fail(err, "Bağlantı testi başarısız.");
  }
}
