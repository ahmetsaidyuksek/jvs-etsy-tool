import "server-only";
import { prisma } from "@/lib/db";
import { getBusinessScope } from "@/lib/business-scope";

// The design folder remains shared. A marketplace link belongs to exactly one shop.
export async function bindShopSection(sectionId: string, etsySectionId: string, origin: "app" | "imported") {
  const { workspaceId, shopRecordId, shop } = await getBusinessScope();
  if (!shopRecordId || !shop || !/^[1-9][0-9]{0,18}$/.test(etsySectionId)) throw new Error("Invalid shop section");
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

export async function createLinkedFolder(name: string, code: string, sortOrder: number, etsySectionId: string) {
  const { workspaceId, shopRecordId, shop } = await getBusinessScope();
  if (!shop || !shopRecordId) throw new Error("Select an active shop");
  return prisma.$transaction(async tx => {
    const data = { etsySectionId, origin: "imported" };
    const section = await tx.section.create({
      data: { name, code, sortOrder, ...(shop.source === "legacy" ? data : {}) },
    });
    if (shop.source === "managed") {
      await tx.shopSection.create({ data: { workspaceId, shopRecordId, sectionId: section.id, ...data } });
    }
    return section;
  });
}
