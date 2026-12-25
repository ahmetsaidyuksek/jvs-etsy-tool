import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { BACKUP_FOLDER_NAME } from "@/lib/backup/format";
import { LIBRARY_FOLDER_NAME } from "@/lib/mockup-library/types";
import { PROFILES_FOLDER_NAME } from "@/lib/profile-media/types";
import { ensureFolderPath, ensureRootFolder, findChildFolderByName } from "./client";
import { getConnectionInfo } from "./connection";
import { DriveError } from "./errors";
import type { FeatureFolderKind } from "./feature-folders-core";
import {readDestinations,slotKey,activePath} from "./destinations";
import { resolveArea } from "./layout";

export const SHOP_ROOT = "Shops";
export const SHARED_ROOT = "Shared Library";
export const DESIGNS_FOLDER_NAME = "Designs";
export const CATALOG_MEDIA_FOLDER_NAME = "Catalog Images";

export const FEATURE_DEFAULT_NAMES: Record<FeatureFolderKind, string> = {
  profiles: PROFILES_FOLDER_NAME,
  mockupLibrary: LIBRARY_FOLDER_NAME,
  catalog: CATALOG_MEDIA_FOLDER_NAME,
  backups: BACKUP_FOLDER_NAME,
};

type FolderKind = FeatureFolderKind | "designs";

// New uploads use only the verified workspace and selected shop. Existing
// resource folder and file IDs stay authoritative, including legacy locations.
async function storageArea(kind: FolderKind) {
  const { shop, shopRecordId, delegated } = await getBusinessScope();
  if (delegated && (!shopRecordId || kind === "catalog" || kind === "backups")) {
    throw new DriveError("Select an assigned shop.", 403);
  }
  if (kind === "backups") return "root";
  if (kind === "catalog" || !shopRecordId) return "shared";
  if (!shop || shop.id !== shopRecordId) throw new DriveError("Shop unavailable.", 403);
  return { shopId: shopRecordId, name: shop.name?.trim() || shop.etsyShopId };
}

async function featureFolder(kind: FolderKind, create: boolean): Promise<string | null> {
  const area = await storageArea(kind);
  const rootId = create ? (await ensureRootFolder()).id : (await getConnectionInfo())?.rootFolderId;
  if (!rootId) return null;
  const parent = area === "root" ? rootId : await resolveArea(rootId, area, create);
  if (!parent) return null;
  const name = kind === "designs" ? DESIGNS_FOLDER_NAME : FEATURE_DEFAULT_NAMES[kind];
  const key = slotKey(typeof area === "object" ? area.shopId : null, name);
  const choice = (await readDestinations(rootId))[key];
  if (choice) return (await activePath(parent,choice)).at(-1)!.id;
  const folder = create ? await ensureFolderPath(parent, name) : await findChildFolderByName(parent, name);
  return folder?.id ?? null;
}

export async function ensureFeatureFolder(kind: FolderKind): Promise<string> {
  const folderId = await featureFolder(kind, true);
  if (!folderId) throw new DriveError("Drive folder unavailable.");
  return folderId;
}

export function ensureDesignsFolder() {
  return ensureFeatureFolder("designs");
}

// Read-only sync planning must never create folders.
export async function peekFeatureFolder(kind: FolderKind): Promise<string | null> {
  try {
    return await featureFolder(kind, false);
  } catch (error) {
    if (error instanceof DriveError && error.status === 404) return null;
    throw error;
  }
}
