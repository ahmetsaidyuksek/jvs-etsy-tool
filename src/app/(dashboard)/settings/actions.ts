"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { deleteConnection, getEtsy } from "@/lib/etsy";
import { WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { prisma } from "@/lib/db";
import {
  DriveError,
  ensureRootFolder,
  findChildFolderByName,
  FOLDER_MIME,
  getFile,
  isDriveConfigured,
  moveFile,
} from "@/lib/drive/client";
import { disconnectGoogle, getConnectionInfo, setRootFolder } from "@/lib/drive/connection";
import { buildMovePlan, type MoveCandidate } from "@/lib/drive/root-move-plan";
import {
  checkPickerShape,
  classifyKeyProbe,
  compareKeyProject,
  googleErrorReason,
  keyConsumerProject,
  type DiagnoseLine,
} from "@/lib/drive/picker-diagnose";
import { PROFILES_FOLDER_NAME } from "@/lib/profile-media/types";
import { MOCKUP_OPTION_KINDS, MOCKUP_OPTION_LABELS, defaultMockupOptionLists, validateOptionList, type MockupOptionLists } from "@/lib/profile-media/options";
import { resetFeeConfig, resetMockupOptions, saveFeeConfig, saveListingDefaults, saveMockupOptions } from "@/lib/settings";
import { syncAllListingsFromEtsy } from "@/lib/sync/sync-all";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  const message = err instanceof Error && err.message ? err.message : fallback;
  return { ok: false, error: message.slice(0, 300) };
}

export async function disconnectAction(): Promise<ActionResult> {
  await requireSession();
  try {
    await deleteConnection();
    await logActivity({ action: "settings.etsy_disconnect", entityType: "settings", label: "Etsy bağlantısı kesildi" });
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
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
    await logActivity({ action: "settings.defaults", entityType: "settings", label: "Varsayılan ilan ayarları kaydedildi" });
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
    return { ok: true };
  } catch (err) {
    return fail(err, "Ayarlar kaydedilemedi.");
  }
}

export async function importListingsAction(): Promise<ActionResult<{ created: number; updated: number; appStatusUpdated: number; missing: number }>> {
  await requireSession();
  try {
    // Tek kod yolu: ana listedeki "Tum listeleri senkron et" ile ayni (uygulama ilanlarinin icerigini ezmez)
    const s = await syncAllListingsFromEtsy();
    await logActivity({
      action: "sync.listings",
      entityType: "listing",
      label: `Etsy ilanları içe aktarıldı/senkronlandı (${s.created} yeni, ${s.updated} güncel)`,
      details: { created: s.created, updated: s.updated, unchanged: s.unchanged, missing: s.missing },
      level: s.missing > 0 ? "warn" : "info",
    });
    revalidatePath("/listings");
    return { ok: true, data: { created: s.created, updated: s.updated, appStatusUpdated: s.appStatusUpdated, missing: s.missing } };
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
    await logActivity({ action: "settings.fees", entityType: "settings", label: "Ücret ayarları kaydedildi" });
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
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
    await logActivity({ action: "settings.fees", entityType: "settings", label: "Ücret ayarları varsayılana sıfırlandı" });
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
    revalidatePath("/profiles");
    return { ok: true };
  } catch (err) {
    return fail(err, "Ücret ayarları sıfırlanamadı.");
  }
}

// --- Google Drive ----------------------------------------------------------------

export async function testDriveAction(): Promise<ActionResult<{ name: string }>> {
  await requireSession();
  if (!isDriveConfigured()) return { ok: false, error: "Google Drive yapılandırılmamış." };
  try {
    const root = await ensureRootFolder();
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
    return { ok: true, data: { name: root.name } };
  } catch (err) {
    if (err instanceof DriveError) {
      revalidatePath("/settings");
    revalidatePath("/bos-mockuplar"); // bağlantı geçersiz olduysa kart güncellensin
      return { ok: false, error: err.message };
    }
    return fail(err, "Bağlantı testi başarısız.");
  }
}

export async function disconnectDriveAction(): Promise<ActionResult> {
  await requireSession();
  try {
    await disconnectGoogle();
    await logActivity({ action: "settings.google_disconnect", entityType: "settings", label: "Google Drive bağlantısı kesildi" });
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
    return { ok: true };
  } catch (err) {
    return fail(err, "Bağlantı kesilemedi.");
  }
}

export type RootFolderCandidate = { id: string; name: string; webViewLink: string | null; isCurrent: boolean };

async function verifyFolder(folderId: string): Promise<{ id: string; name: string; webViewLink: string | null }> {
  const f = await getFile(folderId, "id,name,mimeType,trashed,webViewLink");
  if (f.mimeType !== FOLDER_MIME) throw new DriveError("Seçilen öğe bir klasör değil.", 400);
  if (f.trashed) throw new DriveError("Seçilen klasör Drive'da çöpte.", 400);
  return { id: f.id, name: f.name, webViewLink: f.webViewLink ?? null };
}

/** Picker'dan seçilen klasörü doğrular (erişilebilir, klasör, çöpte değil); onay penceresi için bilgi döndürür. */
export async function checkDriveRootFolderAction(folderId: string): Promise<ActionResult<RootFolderCandidate>> {
  await requireSession();
  try {
    const info = await getConnectionInfo();
    if (!info) return { ok: false, error: "Google Drive bağlı değil." };
    const f = await verifyFolder(String(folderId));
    return { ok: true, data: { ...f, isCurrent: f.id === info.rootFolderId } };
  } catch (err) {
    return fail(err, "Klasör doğrulanamadı.");
  }
}

export type SetRootResult = { name: string; moved: string[]; skipped: string[]; failed: string[] };

/**
 * Ana klasörü değiştirir. move=true ise uygulamanın eski kökteki üst düzey klasörleri
 * (her Bölüm klasörü ve _Profiller) yeni köke taşınır (addParents/removeParents); hiçbir şey silinmez,
 * eski kök klasör olduğu gibi (boş) kalır.
 */
export async function setDriveRootFolderAction(folderId: string, opts: { move: boolean }): Promise<ActionResult<SetRootResult>> {
  await requireSession();
  try {
    const info = await getConnectionInfo();
    if (!info) return { ok: false, error: "Google Drive bağlı değil." };
    const target = await verifyFolder(String(folderId));
    if (target.id === info.rootFolderId) return { ok: false, error: "Bu klasör zaten ana klasör." };

    const result: SetRootResult = { name: target.name, moved: [], skipped: [], failed: [] };
    const oldRootId = info.rootFolderId;
    if (opts.move && oldRootId) {
      const candidates: MoveCandidate[] = [];
      const sections = await prisma.section.findMany({ where: { driveFolderId: { not: null } }, select: { name: true, driveFolderId: true } });
      for (const s of sections) candidates.push({ label: s.name, folderId: s.driveFolderId!, parents: null });
      try {
        const profiles = await findChildFolderByName(oldRootId, PROFILES_FOLDER_NAME);
        if (profiles) candidates.push({ label: PROFILES_FOLDER_NAME, folderId: profiles.id, parents: null });
      } catch {
        result.failed.push(PROFILES_FOLDER_NAME);
      }
      for (const c of candidates) {
        try {
          const f = await getFile(c.folderId, "id,trashed,parents");
          c.parents = f.trashed ? [] : (f.parents ?? []);
        } catch {
          c.parents = null;
        }
      }
      const plan = buildMovePlan({ oldRootId, newRootId: target.id, candidates });
      for (const s of plan.skip) result.skipped.push(s.label);
      for (const m of plan.move) {
        try {
          await moveFile(m.folderId, target.id, oldRootId);
          result.moved.push(m.label);
        } catch {
          result.failed.push(m.label);
        }
      }
    }
    await setRootFolder(target.id, target.name);
    await logActivity({
      action: "settings.drive_root",
      entityType: "settings",
      label: `Drive ana klasörü değiştirildi: ${target.name}`,
      details: { moved: result.moved.length, skipped: result.skipped.length, failed: result.failed.length, withMedia: opts.move },
      level: result.failed.length > 0 ? "warn" : "info",
    });
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
    return { ok: true, data: result };
  } catch (err) {
    return fail(err, "Ana klasör değiştirilemedi.");
  }
}

/**
 * Google Picker anahtarini sunucuda denetler: bicim, proje numarasi ve Google'a anahtarla (OAuth'suz)
 * atilan bir deneme istegi (Referer = sitenin adresi). Anahtarin kendisi sonuca yazilmaz.
 */
export async function diagnosePickerAction(): Promise<ActionResult<{ lines: DiagnoseLine[] }>> {
  await requireSession();
  const apiKey = process.env.GOOGLE_PICKER_API_KEY?.trim();
  const lines = checkPickerShape({
    apiKey,
    projectNumber: process.env.GOOGLE_CLOUD_PROJECT_NUMBER,
    clientId: process.env.GOOGLE_CLIENT_ID,
  });
  if (!apiKey) return { ok: true, data: { lines } };
  let origin = "https://jvs-etsy-tool.vercel.app";
  try {
    origin = new URL(process.env.GOOGLE_REDIRECT_URI ?? "").origin;
  } catch {
    // varsayilan kalir
  }
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?pageSize=1&key=${encodeURIComponent(apiKey)}`,
      { headers: { Referer: `${origin}/` }, cache: "no-store", signal: AbortSignal.timeout(10_000) },
    );
    const body: unknown = await res.json().catch(() => null);
    lines.push(classifyKeyProbe(res.status, body, origin));
    let keyProject = keyConsumerProject(body);
    const codes = [`Drive: HTTP ${res.status}${googleErrorReason(body) ? ` ${googleErrorReason(body)}` : ""}`];
    if (!keyProject) {
      // Projede kapali bir API: yanit anahtarin projesini (consumer) icerir.
      const res2 = await fetch(
        `https://translation.googleapis.com/language/translate/v2/languages?key=${encodeURIComponent(apiKey)}`,
        { headers: { Referer: `${origin}/` }, cache: "no-store", signal: AbortSignal.timeout(10_000) },
      );
      const body2: unknown = await res2.json().catch(() => null);
      keyProject = keyConsumerProject(body2);
      codes.push(`Translate: HTTP ${res2.status}${googleErrorReason(body2) ? ` ${googleErrorReason(body2)}` : ""}`);
    }
    lines.push(compareKeyProject(keyProject, process.env.GOOGLE_CLOUD_PROJECT_NUMBER));
    lines.push({ level: "warn", text: `Google yanıt kodları (teşhis için): ${codes.join(" · ")}` });
  } catch {
    lines.push({ level: "warn", text: "Google'a deneme isteği atılamadı (ağ hatası)." });
  }
  lines.push({
    level: "warn",
    text: "Bu test Google Picker API'nin etkin olup olmadığını göremez: anahtarın projesinde APIs & Services → Library → Google Picker API → Enable olduğundan emin olun. API restrictions kullanıyorsanız listede Google Picker API işaretli olmalı.",
  });
  return { ok: true, data: { lines } };
}

export async function saveMockupOptionsAction(input: MockupOptionLists): Promise<ActionResult<MockupOptionLists>> {
  await requireSession();
  const lists = defaultMockupOptionLists();
  for (const k of MOCKUP_OPTION_KINDS) {
    const v = input?.[k];
    if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return { ok: false, error: "Geçersiz liste." };
    const r = validateOptionList(v, MOCKUP_OPTION_LABELS[k]);
    if (!r.ok) return { ok: false, error: r.error };
    lists[k] = r.list;
  }
  try {
    await saveMockupOptions(lists);
    await logActivity({ action: "settings.mockup_options", entityType: "settings", label: "Boş mockup seçenekleri kaydedildi" });
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
    revalidatePath("/profiles", "layout");
    return { ok: true, data: lists };
  } catch (err) {
    return fail(err, "Seçenekler kaydedilemedi.");
  }
}

export async function resetMockupOptionsAction(): Promise<ActionResult> {
  await requireSession();
  try {
    await resetMockupOptions();
    await logActivity({ action: "settings.mockup_options", entityType: "settings", label: "Boş mockup seçenekleri varsayılana döndürüldü" });
    revalidatePath("/settings");
    revalidatePath("/bos-mockuplar");
    revalidatePath("/profiles", "layout");
    return { ok: true };
  } catch (err) {
    return fail(err, "Seçenekler sıfırlanamadı.");
  }
}
