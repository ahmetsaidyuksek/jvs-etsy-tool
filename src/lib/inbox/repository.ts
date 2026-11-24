import "server-only";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive/connection";
import { countsAsSale } from "@/lib/sales/parse";
import { countShipUrgent } from "@/lib/sales/ship-by";
import { loadSeasonsInPrep } from "@/lib/seasons/queries";
import { colorsWithoutMockup } from "@/lib/mockup-library/links";
import { effectiveColorValue } from "@/lib/mockup-library/types";
import { computeReadiness } from "@/lib/readiness/load";
import { listListingsFull } from "@/lib/repositories/listings";
import { listProfiles } from "@/lib/repositories/profiles";
import { getSyncIssues } from "@/lib/sync-ops/run-store";
import { countLowStock } from "@/lib/stock/queries";
import { countLowSeoListings } from "@/lib/seo/load";
import { countLowUnseenReviews } from "@/lib/reviews/queries";
import { ageInDays, type InboxData } from "./model";

const READINESS_TAKE = 1000;

async function loadOrders(now: Date): Promise<InboxData["orders"]> {
  const [rows, receipts] = await Promise.all([
    prisma.etsyTransaction.findMany({
      where: { printed: false, receipt: { isShipped: false, isPaid: true } },
      select: { receiptId: true, receipt: { select: { status: true, isPaid: true } } },
    }),
    // Kargo tarihi: gonderilmemis, odenmis, iptal edilmemis siparisler
    prisma.etsyReceipt.findMany({ where: { isShipped: false, isPaid: true, shipBy: { not: null } }, select: { shipBy: true, status: true, isPaid: true } }),
  ]);
  const sales = rows.filter((r) => countsAsSale(r.receipt));
  const ship = countShipUrgent(receipts.filter((r) => countsAsSale(r)), now);
  return { unprintedItems: sales.length, unprintedOrders: new Set(sales.map((r) => r.receiptId)).size, shipOverdue: ship.overdue, shipSoon: ship.soon };
}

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
  const [etsy, drive] = await Promise.all([prisma.etsyConnection.findUnique({ where: { id: "default" }, select: { updatedAt: true } }), getConnectionInfo()]);
  // Yalnizca varlik kontrolu: deger asla okunmaz/donmez.
  const secret = process.env.CRON_SECRET;
  return {
    etsyConnected: etsy !== null,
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
  const [orders, listings, mockups, connections, health, lowItems, lowScore, seasonsPrep, lowUnseen] = await Promise.all([
    loadOrders(now),
    loadListings(),
    loadMockups(),
    loadConnections(now),
    loadHealth(),
    countLowStock(),
    countLowSeoListings(),
    loadSeasonsInPrep(now),
    countLowUnseenReviews(now),
  ]);
  return { orders, stock: { lowItems }, listings, seasons: { prep: seasonsPrep }, seo: { lowScore }, reviews: { lowUnseen }, mockups, connections, health };
}
