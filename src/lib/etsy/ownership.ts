import { getBusinessScope } from "@/lib/business-scope";
import "server-only";
import { prisma } from "@/lib/db";
import {
  EtsyOwnershipError,
  IMPORTED_LISTING_MESSAGE,
  IMPORTED_SECTION_MESSAGE,
} from "./ownership-core";

export { EtsyOwnershipError } from "./ownership-core";

/**
 * Etsy'de bu ilana yazilabilir mi? Yalnizca uygulamanin KENDI olusturdugu ilan: origin "app" VE etsyCreatedAt dolu.
 * Kayit yoksa, magazadan iceri aktarildiysa ya da olusturulma zamani yoksa EtsyOwnershipError firlatir.
 */
export async function assertAppOwnedListing(etsyListingId: string | number): Promise<void> {
  const row = await prisma.listing.findUnique({
    where: { etsyListingId: String(etsyListingId) },
    select: { origin: true, etsyCreatedAt: true },
  });
  if (!row || row.origin !== "app" || row.etsyCreatedAt === null) {
    throw new EtsyOwnershipError(IMPORTED_LISTING_MESSAGE);
  }
}

/** assertAppOwnedListing'in bolum karsiligi (Etsy'de bolum guncelleme/silme icin). */
export async function assertAppOwnedSection(etsySectionId: string | number): Promise<void> {
  const { shop } = await getBusinessScope();
  if (!shop) throw new EtsyOwnershipError(IMPORTED_SECTION_MESSAGE);
  const row = shop.source === "managed" ? await prisma.shopSection.findFirst({
    where: { etsySectionId: String(etsySectionId) }, select: { origin: true, etsyCreatedAt: true },
  }) : await prisma.section.findFirst({
    where: { etsySectionId: String(etsySectionId) },
    select: { origin: true, etsyCreatedAt: true },
  });
  if (!row || row.origin !== "app" || row.etsyCreatedAt === null) {
    throw new EtsyOwnershipError(IMPORTED_SECTION_MESSAGE);
  }
}
