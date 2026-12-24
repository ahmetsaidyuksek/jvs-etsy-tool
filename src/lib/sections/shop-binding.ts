import { readSectionSnapshot, selectedShop } from "./remote";
import "server-only";
import { prisma } from "@/lib/db";
import { getBusinessScope } from "@/lib/business-scope";

// A folder must be available in the selected shop. A marketplace link belongs to exactly one shop.
export async function bindShopSection(sectionId: string, etsySectionId: string, origin: "app" | "imported") {
  const { workspaceId, shopRecordId, shop } = await getBusinessScope();
  if (!shopRecordId || !shop || !/^[1-9][0-9]{0,18}$/.test(etsySectionId)) throw new Error("Invalid shop section");
  const folder = await prisma.section.findUniqueOrThrow({ where: { id: sectionId }, select: { id: true, homeShopId: true } });
  if (shop.source === "legacy" && folder.homeShopId !== shopRecordId) throw new Error("Unavailable design folder");
  const data = { etsySectionId, origin, etsyCreatedAt: origin === "app" ? new Date() : null };
  if (shop.source === "legacy") {
    const result = await prisma.section.updateMany({
      where: { id: sectionId, etsySectionId: null, ...(origin === "app" ? { origin: "app" } : {}) }, data,
    });
    if (result.count !== 1) throw new Error("Section missing or already linked");
  } else {
    await prisma.shopSection.create({ data: { workspaceId, shopRecordId, sectionId, ...data } });
  }
}


export async function mapDesignFolder(expectedShop: string, sectionId: string, remoteId: string, unlink: boolean) {
  const { workspaceId, shop } = await selectedShop(expectedShop);
  const folder = await prisma.section.findUniqueOrThrow({
    where: { id: sectionId }, select: { id: true, etsySectionId: true },
  });
  if (!unlink) {
    const snapshot = await readSectionSnapshot(workspaceId, shop.id);
    if (folder.etsySectionId || !snapshot?.sections.some(row => row.id === remoteId)) {
      throw new Error("Unavailable shop section");
    }
    return bindShopSection(folder.id, remoteId, "imported");
  }
  if (folder.etsySectionId !== remoteId) throw new Error("Stale shop link");
  const result = shop.source === "legacy"
    ? await prisma.section.updateMany({
        where: { id: folder.id, etsySectionId: remoteId },
        data: { etsySectionId: null, origin: "app", etsyCreatedAt: null },
      })
    : await prisma.shopSection.deleteMany({
        where: { workspaceId, shopRecordId: shop.id, sectionId: folder.id, etsySectionId: remoteId },
      });
  if (result.count !== 1) throw new Error("Stale shop link");
}
