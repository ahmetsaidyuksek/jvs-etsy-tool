import "server-only";
import { platformPrisma } from "@/lib/db";
import { driveIdSchema } from "@/lib/profile-media/types";

export type MigrationItem = {
  id: string;
  name: string;
  shopId: string | null;
  feature: "Designs" | "Profiles" | "Mockups" | "Catalog Images" | "Backups";
  folder: boolean;
};

function safeName(value: string) {
  return !!value.trim() && !/^\.{1,2}$/.test(value.trim()) && !/[\\/\u0000-\u001f\u007f]/.test(value);
}

/** Inventory only. A DB link does not prove Drive ownership. In particular,
 * picker references and uploads share LibraryMockup's uploaded status. The
 * caller must verify the old managed feature path in Drive before any move. */
export async function migrationItems(workspaceId: string): Promise<MigrationItem[]> {
  if (!workspaceId.trim()) return [];
  const folders = { homeShopId: true, name: true, driveFolderId: true } as const;
  const files = { fileName: true, driveFileId: true, status: true } as const;
  const [shops, sections, profiles, mockups, images] = await platformPrisma.$transaction([
    platformPrisma.authWorkspaceShop.findMany({
      where: { workspaceId, archivedAt: null }, select: { id: true },
    }),
    platformPrisma.section.findMany({
      where: { workspaceId, driveFolderId: { not: null } }, select: { ...folders, origin: true },
    }),
    platformPrisma.listingProfile.findMany({
      where: { workspaceId, driveFolderId: { not: null } }, select: folders,
    }),
    platformPrisma.libraryMockup.findMany({
      where: { workspaceId, driveFileId: { not: null } }, select: { ...files, homeShopId: true },
    }),
    platformPrisma.modelMedia.findMany({
      where: { workspaceId, driveFileId: { not: null } }, select: { ...files, source: true },
    }),
  ]);
  const active = new Set(shops.map(shop => shop.id).filter(id => /^(?:legacy:)?[\w.-]+$/.test(id) && safeName(id)));
  const candidates = new Map<string, MigrationItem | null>();
  // A duplicated ID could redirect another shop's data. Even an archived or
  // ineligible reference disqualifies the ID regardless of encounter order.
  function add(id: string | null, name: string, shopId: string | null, feature: MigrationItem["feature"], folder: boolean, eligible: boolean) {
    if (!id || !driveIdSchema.safeParse(id).success) return;
    const valid = eligible && !candidates.has(id) && safeName(name) && (shopId === null || active.has(shopId));
    candidates.set(id, valid ? { id, name, shopId, feature, folder } : null);
  }
  for (const row of sections) add(row.driveFolderId, row.name, row.homeShopId, "Designs", true, row.origin === "app");
  for (const row of profiles) add(row.driveFolderId, row.name, row.homeShopId, "Profiles", true, true);
  for (const row of mockups) add(row.driveFileId, row.fileName, row.homeShopId, "Mockups", false, row.status === "uploaded");
  // Catalog images belong to the shared workspace. Backups are enumerated
  // directly in Drive and have no per-file database record.
  for (const row of images) {
    add(row.driveFileId, row.fileName, null, "Catalog Images", false,
      row.status === "uploaded" && (row.source === "upload" || row.source === "chart"));
  }
  return [...candidates.values()].filter((item): item is MigrationItem => item !== null)
    .sort((a, b) => a.id.localeCompare(b.id));
}
