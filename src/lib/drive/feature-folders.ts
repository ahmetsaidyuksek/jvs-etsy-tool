// Ozellik basina Drive klasoru: Profiller, Mockup sablonlari (bos mockup kutuphanesi) ve Yedekler icin ayri kok secilebilir.
// Secilmezse eskisi gibi ana klasorun (Tasarimlar koku) altindaki varsayilan alt klasor kullanilir.
import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { prisma } from "@/lib/db";
import { BACKUP_FOLDER_NAME } from "@/lib/backup/format";
import { LIBRARY_FOLDER_NAME } from "@/lib/mockup-library/types";
import { PROFILES_FOLDER_NAME } from "@/lib/profile-media/types";

/** Katalog modellerinin sabit gorselleri (size chart, color chart, bakim...) */
export const CATALOG_MEDIA_FOLDER_NAME = "Catalog Images";
import { DriveError } from "./errors";
import { ensureFolderPath, ensureRootFolder, findChildFolderByName, getFile, moveFile, renameFile, FOLDER_MIME } from "./client";
import { getConnectionInfo } from "./connection";
import { FEATURE_FOLDER_KINDS, featureFolderKey, parseFeatureFolder, type FeatureFolderKind, type FeatureFolderSetting } from "./feature-folders-core";

export { FEATURE_FOLDER_KINDS, type FeatureFolderKind, type FeatureFolderSetting };

/** Varsayilan alt klasor adlari (ana klasorun altinda). Drive'daki mevcut klasor adlari degismez. */
export const FEATURE_DEFAULT_NAMES: Record<FeatureFolderKind, string> = {
  profiles: PROFILES_FOLDER_NAME,
  mockupLibrary: LIBRARY_FOLDER_NAME,
  backups: BACKUP_FOLDER_NAME,
  catalog: CATALOG_MEDIA_FOLDER_NAME,
};

export async function getFeatureFolderSetting(kind: FeatureFolderKind): Promise<FeatureFolderSetting | null> {
  const row = await prisma.setting.findUnique({ where: { key: featureFolderKey(kind) } });
  return parseFeatureFolder(row?.value);
}

export async function getAllFeatureFolderSettings(): Promise<Record<FeatureFolderKind, FeatureFolderSetting | null>> {
  const rows = await prisma.setting.findMany({ where: { key: { in: FEATURE_FOLDER_KINDS.map(featureFolderKey) } } });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(FEATURE_FOLDER_KINDS.map((k) => [k, parseFeatureFolder(map.get(featureFolderKey(k)))])) as Record<FeatureFolderKind, FeatureFolderSetting | null>;
}

async function saveSetting(kind: FeatureFolderKind, value: FeatureFolderSetting | null): Promise<void> {
  const key = featureFolderKey(kind);
  if (!value) await prisma.setting.deleteMany({ where: { key } });
  else await prisma.setting.upsert({ where: { key }, create: { key, value: JSON.stringify(value) }, update: { value: JSON.stringify(value) } });
}

/** Secilen ozel klasor hala kullanilabilir mi (klasor, copte degil)? Kullanilamazsa null. */
async function usableCustom(kind: FeatureFolderKind): Promise<FeatureFolderSetting | null> {
  const custom = await getFeatureFolderSetting(kind);
  if (!custom) return null;
  try {
    const f = await getFile(custom.id, "id,name,mimeType,trashed");
    if (f.trashed || f.mimeType !== FOLDER_MIME) return null;
    if (f.name !== custom.name) await saveSetting(kind, { id: f.id, name: f.name });
    return { id: f.id, name: f.name };
  } catch (err) {
    if (err instanceof DriveError && (err.status === 404 || err.status === 403)) return null;
    throw err;
  }
}

/** Tasarimlar (bolumler) klasoru: <kok>/<ana tur>/Designs/<bolum> */
export const DESIGNS_FOLDER_NAME = "Designs";
/** Ana ture gore ayrilan ozellikler: <kok>/<ana tur>/<varsayilan ad>. Yedekler ve tasarim studyosu kokte kalir. */
export const PER_CATEGORY_KINDS: readonly FeatureFolderKind[] = ["profiles", "mockupLibrary", "catalog"];

/** Drive klasor adi olarak ana tur adi ("/" ve gecersiz karakterler temizlenir). */
export const categoryFolderName = (name: string): string => name.replace(/[\\/:*?"<>|]+/g, "-").trim().slice(0, 100) || "General";

/** Ana tur (verilmezse ilk ana tur); hic yoksa null. */
async function categoryOrFirst(categoryId?: string | null): Promise<{ id: string; name: string } | null> {
  if (categoryId) {
    const c = await prisma.catalogCategory.findUnique({ where: { id: categoryId }, select: { id: true, name: true } });
    if (c) return c;
  }
  return prisma.catalogCategory.findFirst({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } });
}

/** <kok>/<ana tur> klasoru (gerekirse olusturulur); ana tur yoksa kok. */
async function shopRoot(rootId:string){
  const {shopRecordId}=await getBusinessScope();
  if(!shopRecordId) return rootId;
  const parent=await ensureFolderPath(rootId,"Shops");
  return (await ensureFolderPath(parent.id,shopRecordId)).id;
}
export async function ensureCategoryFolder(categoryId?: string | null, common=false): Promise<string> {
  const root = await ensureRootFolder();
  const base = common ? root.id : await shopRoot(root.id);
  const cat = await categoryOrFirst(categoryId);
  if (!cat) return base;
  return (await ensureFolderPath(base, categoryFolderName(cat.name))).id;
}

/** Yeni ana tur: <kok>/<ana tur> ve alt klasorleri (Profiles, Blank Mockups, Catalog Images, Designs) olusturulur. */
export async function ensureCategoryTree(categoryId: string): Promise<void> {
  const base = await ensureCategoryFolder(categoryId);
  for (const k of PER_CATEGORY_KINDS) await ensureFolderPath(base, FEATURE_DEFAULT_NAMES[k]);
  await ensureFolderPath(base, DESIGNS_FOLDER_NAME);
}

/** Ana tur adi degisince Drive klasoru de yeniden adlandirilir (en iyi caba). */
export async function renameCategoryFolder(oldName: string, newName: string): Promise<void> {
  const info = await getConnectionInfo();
  if (!info?.rootFolderId || categoryFolderName(oldName) === categoryFolderName(newName)) return;
  const f = await findChildFolderByName(info.rootFolderId, categoryFolderName(oldName));
  if (f && !(await findChildFolderByName(info.rootFolderId, categoryFolderName(newName)))) await renameFile(f.id, categoryFolderName(newName));
}

/** <kok>/<ana tur>/Designs */
export async function ensureDesignsFolder(categoryId?: string | null): Promise<string> {
  return (await ensureFolderPath(await ensureCategoryFolder(categoryId), DESIGNS_FOLDER_NAME)).id;
}

/** Modellerin ana turu (ilk modelinki); yoksa null. */
export async function categoryIdOfModels(modelIds: readonly string[]): Promise<string | null> {
  if (!modelIds.length) return null;
  const m = await prisma.catalogModel.findFirst({ where: { id: { in: [...modelIds] } }, select: { brand: { select: { categoryId: true } } } });
  return m?.brand.categoryId ?? null;
}

/**
 * Ozelligin klasoru: secilen ozel klasor; yoksa profiller / mockup sablonlari / katalog gorselleri icin
 * <kok>/<ana tur>/<ad>, yedekler ve studyo icin <kok>/<ad> (gerekirse olusturulur).
 */
export async function ensureFeatureFolder(kind: FeatureFolderKind, categoryId?: string | null): Promise<string> {
  const custom = await usableCustom(kind);
  if (custom) return kind==="profiles"||kind==="mockupLibrary" ? shopRoot(custom.id) : custom.id;
  const base = PER_CATEGORY_KINDS.includes(kind) ? await ensureCategoryFolder(categoryId,kind==='catalog') : (await ensureRootFolder()).id;
  return (await ensureFolderPath(base, FEATURE_DEFAULT_NAMES[kind])).id;
}

/** Klasor olusturmadan bakar (senkron plani icin): ozel klasor ya da kokteki varsayilan alt klasor; yoksa null. */
export async function peekFeatureFolder(kind: FeatureFolderKind, categoryId?: string | null): Promise<string | null> {
  const custom = await getFeatureFolderSetting(kind);
  if (custom) return custom.id;
  const info = await getConnectionInfo();
  if (!info?.rootFolderId) return null;
  try {
    let base: string | null = info.rootFolderId;
    if (PER_CATEGORY_KINDS.includes(kind)) {
      const cat = await categoryOrFirst(categoryId);
      if (cat) base = (await findChildFolderByName(info.rootFolderId, categoryFolderName(cat.name)))?.id ?? null;
    }
    if (!base) return null;
    return (await findChildFolderByName(base, FEATURE_DEFAULT_NAMES[kind]))?.id ?? null;
  } catch {
    return null;
  }
}

export type SetFeatureFolderResult = { name: string; moved: number; failed: number };

/** Dosya/klasoru (tek ust klasorlu) hedef klasore tasir; zaten oradaysa atlar. */
async function moveInto(id: string, targetId: string): Promise<"moved" | "skipped"> {
  const f = await getFile(id, "id,trashed,parents");
  const parents = (f as { parents?: string[] }).parents ?? [];
  if (f.trashed || parents.includes(targetId)) return "skipped";
  if (parents.length === 0) return "skipped";
  await moveFile(id, targetId, parents[0]);
  return "moved";
}

/**
 * Ozel klasor secer. `move` ise mevcut icerik yeni klasore TASINIR (hicbir sey silinmez):
 * profiller -> her profil klasoru; mockup sablonlari -> kutuphane dosyalari; yedekler -> tasinmaz (eski yedekler yerinde kalir).
 */
export async function setFeatureFolder(kind: FeatureFolderKind, folderId: string, opts: { move: boolean }): Promise<SetFeatureFolderResult> {
  const f = await getFile(folderId, "id,name,mimeType,trashed");
  if (f.mimeType !== FOLDER_MIME || f.trashed) throw new DriveError("Choose a valid folder.", 400);
  let moved = 0;
  let failed = 0;
  if (opts.move) {
    const ids: string[] =
      kind === "profiles"
        ? (await prisma.listingProfile.findMany({ where: { driveFolderId: { not: null } }, select: { driveFolderId: true } })).map((p) => p.driveFolderId!)
        : kind === "mockupLibrary"
          ? (await prisma.libraryMockup.findMany({ where: { driveFileId: { not: null } }, select: { driveFileId: true } })).map((m) => m.driveFileId!)
          : [];
    for (const id of ids) {
      try {
        if ((await moveInto(id, f.id)) === "moved") moved++;
      } catch {
        failed++;
      }
    }
  }
  await saveSetting(kind, { id: f.id, name: f.name });
  return { name: f.name, moved, failed };
}

/** Ozel klasoru kaldirir: yeni dosyalar yeniden ana klasorun altindaki varsayilan alt klasore gider (mevcut dosyalar tasinmaz). */
export async function clearFeatureFolder(kind: FeatureFolderKind): Promise<void> {
  await saveSetting(kind, null);
}
