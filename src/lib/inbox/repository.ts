import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { getConnectionStatus } from "@/lib/etsy";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive/connection";
import { colorsWithoutMockup } from "@/lib/mockup-library/links";
import { effectiveColorValue } from "@/lib/mockup-library/types";
import { computeReadiness } from "@/lib/readiness/load";
import { listListingsFull } from "@/lib/repositories/listings";
import { listProfiles } from "@/lib/repositories/profiles";
import { getSyncIssues } from "@/lib/sync-ops/run-store";
import { ageInDays, type InboxData } from "./model";

const READINESS_TAKE = 1000;

async function loadListings(): Promise<InboxData["listings"]> {
  const [neverSent, dirty, pushErrors, apps] = await Promise.all([
    prisma.listing.count({ where: { origin: "app", syncStatus: "local" } }),
    prisma.listing.count({ where: { origin: "app", syncStatus: "dirty" } }),
    prisma.listing.count({ where: { origin: "app", syncStatus: "error" } }),
    listListingsFull({ origin: "app", take: READINESS_TAKE }),
  ]);
  const readiness = await computeReadiness(apps);
  let readinessErrors = 0;
  for (const r of readiness.values()) if (r.applicable && r.errors > 0) readinessErrors++;
  return { readinessErrors, neverSent, dirty, pushErrors };
}

async function loadMockups(): Promise<InboxData["mockups"]> {
  const [noListings, skusWithoutMockups, profiles, linkRows] = await Promise.all([
    prisma.sku.findMany({ where: { status: "ready", listings: { none: {} } }, select: { id: true, sectionId: true }, orderBy: { code: "asc" } }),
    prisma.sku.count({ where: { listings: { some: { origin: "app" } }, generatedMockups: { none: { status: "uploaded" } } } }),
    listProfiles(),
    prisma.profileMockupLink.findMany({
      where: { libraryMockup: { status: "uploaded", driveFileId: { not: null } } },
      select: { profileId: true, colorValue: true, libraryMockup: { select: { color: { select: { name: true } } } } },
    }),
  ]);
  const profilesMissingColors: InboxData["mockups"]["profilesMissingColors"] = [];
  for (const p of profiles) {
    if (!p.isActive || p.colors.length === 0) continue;
    const mine = linkRows.filter((l) => l.profileId === p.id).map((l) => ({ colorValue: effectiveColorValue(l.colorValue, l.libraryMockup.color.name) }));
    const missing = colorsWithoutMockup(p.colors.map((c) => c.value), mine);
    if (missing.length > 0) profilesMissingColors.push({ id: p.id, name: p.name, colors: missing });
  }
  return { skusWithoutListings: noListings, skusWithoutMockups, profilesMissingColors };
}

async function loadConnections(now: Date): Promise<InboxData["connections"]> {
  const { shop, session, workspaceId } = await getBusinessScope();
  const [status, drive] = await Promise.all([getConnectionStatus(), getConnectionInfo()]);
  const etsy = !status.connected || !shop ? null : shop.source === "managed"
    ? (await prisma.authWorkspaceShop.findFirst({
        where: { id: shop.id, workspaceId, archivedAt: null, source: "managed" },
        select: { credential: { select: { updatedAt: true } } },
      }))?.credential
    : session?.legacyAccess ? await prisma.etsyConnection.findFirst({
        where: { id: "default", shopId: shop.etsyShopId }, select: { updatedAt: true },
      }) : null;
  // Yalnizca varlik kontrolu: deger asla okunmaz/donmez.
  const secret = process.env.CRON_SECRET;
  return {
    etsyConnected: !!etsy,
    etsyTokenAgeDays: ageInDays(etsy?.updatedAt ?? null, now),
    driveConnected: drive !== null,
    driveRootFolder: Boolean(drive?.rootFolderId),
    cronSecretOk: Boolean(secret && secret.length >= 16),
  };
}

async function loadHealth(): Promise<InboxData["health"]> {
  const r = await getSyncIssues();
  return { syncPending: r.totalPending, syncKindsWithIssues: r.issues.length, syncErrorKinds: r.errors.length };
}

/** Gelen kutusu icin tum veriyi toplu okur (yalnizca okur). */
export async function loadInboxData(now = new Date()): Promise<InboxData> {
  const [listings, mockups, connections, health] = await Promise.all([
    loadListings(),
    loadMockups(),
    loadConnections(now),
    loadHealth(),
  ]);
  return { listings, mockups, connections, health };
}
