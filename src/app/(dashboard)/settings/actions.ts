"use server";

import { revalidatePath } from "next/cache";
import { saveCostDefaults, saveMockupBadges, type CostDefaults } from "@/lib/settings";
import type { MockupBadges } from "@/lib/mockups/badges";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireAccountSession, requireOwnerWorkspaceSession } from "@/lib/auth";
import { selectedSettingsShop, writeManagedSettings } from "@/lib/etsy/shop-settings";
import { getShopApi } from "@/lib/etsy/scoped-shop";
import { archiveWorkspaceShop, ShopAccessError } from "@/lib/etsy/shop-registry";
import { listingDefaultsEntries, FEE_SETTING_KEYS, COSTS_KEY } from "@/lib/settings";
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
import { clearFeatureFolder, setFeatureFolder, type SetFeatureFolderResult } from "@/lib/drive/feature-folders";
import { isFeatureFolderKind } from "@/lib/drive/feature-folders-core";
import { applyDefaultsToDrafts, resetFeeConfig, saveFeeConfig, saveListingDefaults, type ApplyDefaultsResult, type ListingDefaultsScope } from "@/lib/settings";
import { serverError, tr } from "@/lib/i18n/server-errors";
import type { TranslationKey } from "@/lib/i18n/types";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

async function fail(err: unknown, key: TranslationKey): Promise<{ ok: false; error: string }> {
  return { ok: false, error: await serverError(err, key) };
}

async function settingsTarget(expectedId:string|null){
  if(expectedId!==null&&typeof expectedId!=="string")throw new ShopAccessError("connectionChanged");
  const session=await requireAccountSession();
  return {session,...await selectedSettingsShop(session,expectedId)};
}
export async function disconnectAction(expectedId:string|null): Promise<ActionResult> {
  try {
    const target=await settingsTarget(expectedId);
    if(!target.legacy && target.selected){
      await archiveWorkspaceShop(target.session,target.selected.id);
      revalidatePath("/shops"); revalidatePath("/settings"); revalidatePath("/");
      return {ok:true};
    }
    await deleteConnection(target.selected?.etsyShopId);
    await logActivity({ action: "settings.etsy_disconnect", entityType: "settings", label: "Disconnected Etsy" });
    revalidatePath("/settings");
    revalidatePath("/mockup-templates");
    return { ok: true };
  } catch (err) {
    return await fail(err, "srv.settings.disconnectFailed");
  }
}

export async function testConnectionAction(expectedId:string|null): Promise<ActionResult<{ userId: number; shopId: number | null }>> {
  try {
    const target=await settingsTarget(expectedId);
    const api=target.selected?await getShopApi(target.session,target.selected.id):await getEtsy();
    const me=await api.getMe();
    if(target.selected && (String(me.shop_id)!==target.selected.etsyShopId || String((await api.getShop()).shop_id)!==target.selected.etsyShopId))throw new ShopAccessError("connectionChanged");
    return { ok: true, data: { userId: me.user_id, shopId: me.shop_id ?? null } };
  } catch (err) {
    return await fail(err, "srv.settings.testFailed");
  }
}

const numericId = z.string().regex(/^\d+$/, "Invalid ID");
const feeSchema = (m: { listing: string; transaction: string; payment: string; fixed: string; offsite: string }) =>
  z.object({
    listingFee: z.number(m.listing).min(0).max(100),
    transactionPct: z.number(m.transaction).min(0).max(50),
    paymentPct: z.number(m.payment).min(0).max(50),
    paymentFixed: z.number(m.fixed).min(0).max(100),
    offsiteAdsPct: z.number(m.offsite).min(0).max(50),
  });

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

export async function saveDefaultsAction(input: DefaultsInput, opts: { applyToDrafts?: boolean; scope?: ListingDefaultsScope; expectedId:string|null }): Promise<ActionResult<ApplyDefaultsResult | null>> {
  const parsed = defaultsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid values." };
  }
  try {
    const scope = z.enum(["all", "general", "production"]).parse(opts.scope ?? "all");
    const target=await settingsTarget(opts.expectedId);
    if(!target.legacy&&target.selected){
      await writeManagedSettings(target.session,target.selected.id,listingDefaultsEntries(parsed.data,scope));
      revalidatePath("/settings");
      return {ok:true,data:null};
    }
    await saveListingDefaults(parsed.data, scope);
    let applied: ApplyDefaultsResult | null = null;
    if (opts.applyToDrafts) applied = await applyDefaultsToDrafts(parsed.data, scope);
    await logActivity({
      action: "settings.defaults",
      entityType: "settings",
      label: applied ? `Saved and synced default listing settings (${applied.listings} draft${applied.listings === 1 ? "" : "s"}, ${applied.profiles} profile${applied.profiles === 1 ? "" : "s"})` : "Saved default listing settings",
      details: applied ?? undefined,
    });
    revalidatePath("/settings");
    revalidatePath("/mockup-templates");
    if (applied) {
      revalidatePath("/listings");
      revalidatePath("/profiles");
    }
    return { ok: true, data: applied };
  } catch (err) {
    return await fail(err, "srv.settings.saveFailed");
  }
}

export type FeeInput = { listingFee: number; transactionPct: number; paymentPct: number; paymentFixed: number; offsiteAdsPct: number };

export async function saveFeeConfigAction(input: FeeInput,expectedId:string|null): Promise<ActionResult> {
  const parsed = feeSchema({
    listing: await tr("srv.settings.feeListing"),
    transaction: await tr("srv.settings.feeTransaction"),
    payment: await tr("srv.settings.feePayment"),
    fixed: await tr("srv.settings.feeFixed"),
    offsite: await tr("srv.settings.feeOffsite"),
  }).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid values." };
  }
  const v = parsed.data;
  try {
    const target=await settingsTarget(expectedId);
    const fees={
      listingFeeCents: Math.round(v.listingFee * 100),
      transactionRate: Math.round(v.transactionPct * 1000) / 100000,
      paymentRate: Math.round(v.paymentPct * 1000) / 100000,
      paymentFixedCents: Math.round(v.paymentFixed * 100),
      offsiteAdsRate: Math.round(v.offsiteAdsPct * 1000) / 100000,
    };
    if(!target.legacy&&target.selected){
      await writeManagedSettings(target.session,target.selected.id,Object.entries(FEE_SETTING_KEYS).map(([k,key])=>[key,String(fees[k as keyof typeof fees])]));
      revalidatePath("/settings");return {ok:true};
    }
    await saveFeeConfig(fees);
    await logActivity({ action: "settings.fees", entityType: "settings", label: "Saved fee settings" });
    revalidatePath("/settings");
    revalidatePath("/mockup-templates");
    revalidatePath("/profiles");
    return { ok: true };
  } catch (err) {
    return await fail(err, "srv.settings.feeSaveFailed");
  }
}

export async function resetFeeConfigAction(expectedId:string|null): Promise<ActionResult> {
  try {
    const target=await settingsTarget(expectedId);
    if(!target.legacy&&target.selected){
      await writeManagedSettings(target.session,target.selected.id,Object.values(FEE_SETTING_KEYS).map(key=>[key,null]));
      revalidatePath("/settings");return {ok:true};
    }
    await resetFeeConfig();
    await logActivity({ action: "settings.fees", entityType: "settings", label: "Reset fee settings to defaults" });
    revalidatePath("/settings");
    revalidatePath("/mockup-templates");
    revalidatePath("/profiles");
    return { ok: true };
  } catch (err) {
    return await fail(err, "srv.settings.feeResetFailed");
  }
}

// --- Google Drive ----------------------------------------------------------------

export async function testDriveAction(): Promise<ActionResult<{ name: string }>> {
  await requireOwnerWorkspaceSession();
  if (!isDriveConfigured()) return { ok: false, error: (await tr("srv.settings.driveNotConfigured")) };
  try {
    const root = await ensureRootFolder();
    revalidatePath("/settings");
    revalidatePath("/mockup-templates");
    return { ok: true, data: { name: root.name } };
  } catch (err) {
    if (err instanceof DriveError) {
      revalidatePath("/settings");
    revalidatePath("/mockup-templates"); // bağlantı geçersiz olduysa kart güncellensin
      return { ok: false, error: err.message };
    }
    return await fail(err, "srv.settings.testFailed");
  }
}

export async function disconnectDriveAction(): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  try {
    await disconnectGoogle();
    await logActivity({ action: "settings.google_disconnect", entityType: "settings", label: "Disconnected Google Drive" });
    revalidatePath("/settings");
    revalidatePath("/mockup-templates");
    return { ok: true };
  } catch (err) {
    return await fail(err, "srv.settings.disconnectFailed");
  }
}

export type RootFolderCandidate = { id: string; name: string; webViewLink: string | null; isCurrent: boolean };

async function verifyFolder(folderId: string): Promise<{ id: string; name: string; webViewLink: string | null }> {
  const f = await getFile(folderId, "id,name,mimeType,trashed,webViewLink");
  if (f.mimeType !== FOLDER_MIME) throw new DriveError(await tr("srv.settings.notAFolder"), 400);
  if (f.trashed) throw new DriveError(await tr("srv.settings.folderTrashed"), 400);
  return { id: f.id, name: f.name, webViewLink: f.webViewLink ?? null };
}

/** Picker'dan seçilen klasörü doğrular (erişilebilir, klasör, çöpte değil); onay penceresi için bilgi döndürür. */
export async function checkDriveRootFolderAction(folderId: string): Promise<ActionResult<RootFolderCandidate>> {
  await requireOwnerWorkspaceSession();
  try {
    const info = await getConnectionInfo();
    if (!info) return { ok: false, error: (await tr("srv.settings.driveNotConnected")) };
    const f = await verifyFolder(String(folderId));
    return { ok: true, data: { ...f, isCurrent: f.id === info.rootFolderId } };
  } catch (err) {
    return await fail(err, "srv.settings.folderVerifyFailed");
  }
}

export type SetRootResult = { name: string; moved: string[]; skipped: string[]; failed: string[] };

/**
 * Ana klasörü değiştirir. move=true ise uygulamanın eski kökteki üst düzey klasörleri
 * (her Bölüm klasörü ve Profiles) yeni köke taşınır (addParents/removeParents); hiçbir şey silinmez,
 * eski kök klasör olduğu gibi (boş) kalır.
 */
export async function setDriveRootFolderAction(folderId: string, opts: { move: boolean }): Promise<ActionResult<SetRootResult>> {
  await requireOwnerWorkspaceSession();
  try {
    const info = await getConnectionInfo();
    if (!info) return { ok: false, error: (await tr("srv.settings.driveNotConnected")) };
    const target = await verifyFolder(String(folderId));
    if (target.id === info.rootFolderId) return { ok: false, error: (await tr("srv.settings.sameRoot")) };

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
      label: `Changed the Drive root folder to ${target.name}`,
      details: { moved: result.moved.length, skipped: result.skipped.length, failed: result.failed.length, withMedia: opts.move },
      level: result.failed.length > 0 ? "warn" : "info",
    });
    revalidatePath("/settings");
    revalidatePath("/mockup-templates");
    return { ok: true, data: result };
  } catch (err) {
    return await fail(err, "srv.settings.rootChangeFailed");
  }
}

/**
 * Google Picker anahtarini sunucuda denetler: bicim, proje numarasi ve Google'a anahtarla (OAuth'suz)
 * atilan bir deneme istegi (Referer = sitenin adresi). Anahtarin kendisi sonuca yazilmaz.
 */
export async function diagnosePickerAction(): Promise<ActionResult<{ lines: DiagnoseLine[] }>> {
  await requireOwnerWorkspaceSession();
  const apiKey = process.env.GOOGLE_PICKER_API_KEY?.trim();
  const lines = checkPickerShape({
    apiKey,
    projectNumber: process.env.GOOGLE_CLOUD_PROJECT_NUMBER,
    clientId: process.env.GOOGLE_CLIENT_ID,
  });
  if (!apiKey) return { ok: true, data: { lines } };
  let origin: string;
  try {
    origin = new URL(process.env.GOOGLE_REDIRECT_URI ?? "").origin;
  } catch {
    lines.push({ level: "error", text: "Enter a valid callback URL for GOOGLE_REDIRECT_URI." });
    return { ok: true, data: { lines } };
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
    lines.push({ level: "warn", text: `Google response codes for troubleshooting — ${codes.join(" · ")}` });
  } catch {
    lines.push({ level: "warn", text: "A network error prevented the test request to Google." });
  }
  lines.push({
    level: "warn",
    text: "This test cannot verify whether the Google Picker API is enabled. In the project that owns the key, go to APIs & Services → Library → Google Picker API and select Enable. If you use API restrictions, include the Google Picker API in the list.",
  });
  return { ok: true, data: { lines } };
}

// --- Ozellik klasorleri (Profiller, Mockup sablonlari, Yedekler) ---------------------------------

export async function setFeatureFolderAction(kind: string, folderId: string, opts: { move: boolean }): Promise<ActionResult<SetFeatureFolderResult>> {
  await requireOwnerWorkspaceSession();
  if (!isFeatureFolderKind(kind)) return { ok: false, error: await tr("srv.settings.folderVerifyFailed") };
  try {
    if (!(await getConnectionInfo())) return { ok: false, error: await tr("srv.settings.driveNotConnected") };
    const r = await setFeatureFolder(kind, String(folderId), { move: opts.move === true });
    await logActivity({
      action: "settings.drive_root",
      entityType: "settings",
      label: `Changed the Drive folder for ${kind} to ${r.name}`,
      details: { kind, moved: r.moved, failed: r.failed },
      level: r.failed > 0 ? "warn" : "info",
    });
    revalidatePath("/settings");
    revalidatePath("/mockup-templates");
    return { ok: true, data: r };
  } catch (err) {
    return await fail(err, "srv.settings.folderVerifyFailed");
  }
}

export async function clearFeatureFolderAction(kind: string): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  if (!isFeatureFolderKind(kind)) return { ok: false, error: await tr("srv.settings.folderVerifyFailed") };
  try {
    await clearFeatureFolder(kind);
    await logActivity({ action: "settings.drive_root", entityType: "settings", label: `Restored the default Drive folder for ${kind}`, details: { kind } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (err) {
    return await fail(err, "srv.settings.saveFailed");
  }
}

/** Genel urun maliyetleri (baski, ambalaj, kargo, diger; USD, kalem basina). */
export async function saveCostDefaultsAction(input: CostDefaults,expectedId:string|null): Promise<ActionResult> {
  const n = z.number().min(0).max(1000);
  const p = z.object({ print: n, packaging: n, shipping: n, other: n }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid value." };
  try {
    const target=await settingsTarget(expectedId);
    if(!target.legacy&&target.selected){
      await writeManagedSettings(target.session,target.selected.id,[[COSTS_KEY,JSON.stringify(p.data)]]);
      revalidatePath("/settings");return {ok:true};
    }
  }catch(err){return fail(err,"srv.settings.saveFailed");}
  await saveCostDefaults(p.data);
  await logActivity({ action: "settings.costs", entityType: "settings", label: "Updated general product costs", details: p.data });
  revalidatePath("/settings");
  return { ok: true };
}

/** Mockup etiketleri (renk adi, "Made in USA"...) kaydedilir; sonraki mockup uretimlerinde cizilir. */
export async function saveMockupBadgesAction(input: unknown): Promise<{ ok: true; data: MockupBadges } | { ok: false; error: string }> {
  await requireOwnerWorkspaceSession();
  try {
    const data = await saveMockupBadges(input);
    await logActivity({ action: "settings.mockup_badges", entityType: "settings", label: data.enabled ? "Enabled mockup badges" : "Disabled mockup badges" }).catch(() => undefined);
    revalidatePath("/settings");
    return { ok: true, data };
  } catch {
    return { ok: false, error: await tr("srv.invalidValue") };
  }
}
