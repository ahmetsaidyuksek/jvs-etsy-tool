import "server-only";
import { tr } from "@/lib/i18n/server-errors";
import { getBusinessScope } from "@/lib/business-scope";
import { logActivity } from "@/lib/activity/log";
import { prisma } from "@/lib/db";
import { DriveError, getConnectionInfo, renameFile, trashFile, untrashFile } from "@/lib/drive";
import { EtsyApiError, getEtsy } from "@/lib/etsy";
import { ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";
import { MAX_DESIGNS_PER_SKU } from "@/lib/etsy/limits";
import { mapLimit } from "@/lib/uploads/core";
import { applyNumbering, refreshSku } from "@/lib/uploads/designs";
import { confirmationRequirement, type ConfirmRequirement } from "./confirm";
import { adjustDesignQuestionJson, remapDesignSnapshot } from "./design-sync";
import { deleteEtsyDrafts, type DraftCandidate, type DraftSkip, type EtsyDraftPort } from "./etsy-drafts";
import {
  DELEGATE,
  TABLE_ORDER,
  countsOf,
  daysLeft,
  expiresAtFrom,
  parseJsonList,
  parseSnapshot,
  rowsOf,
  serializeSnapshot,
  type Counts,
  type Row,
  type Snapshot,
  type TableName,
  type TrashKind,
} from "./model";
import { TrashError, applyDelete, buildPlan, chunk, type Db, type DeleteRequest, type ListingBrief, type Plan } from "./plan";
import { emptyRestoreState, resolveRestore, type RestoreState } from "./resolve";

export { TrashError };
export type { DeleteRequest };

// --- Portlar (Drive/Etsy; testlerde sahteleri kullanilir) ------------------------------------

export type Ports = {
  drive: {
    connected(): Promise<boolean>;
    trash(id: string): Promise<void>;
    untrash(id: string): Promise<void>;
    rename(id: string, name: string): Promise<void>;
  };
  etsy: EtsyDraftPort;
  writesEnabled: boolean;
  now(): Date;
};

function isNotFound(err: unknown): boolean {
  return err instanceof DriveError && err.status === 404;
}

function describe(err: unknown): string {
  return err instanceof Error && err.message ? err.message.slice(0, 200) : "unknown error";
}

export function realPorts(): Ports {
  return {
    drive: {
      connected: async () => (await getConnectionInfo()) !== null,
      trash: async (id) => {
        try {
          await trashFile(id);
        } catch (err) {
          if (!isNotFound(err)) throw err;
        }
      },
      untrash: untrashFile,
      rename: async (id, name) => {
        await renameFile(id, name);
      },
    },
    etsy: {
      getState: async (id) => {
        const api = await getEtsy();
        try {
          return (await api.getListing(id)).state;
        } catch (err) {
          if (err instanceof EtsyApiError && err.status === 404) return null;
          throw err;
        }
      },
      remove: async (id) => {
        await (await getEtsy()).deleteListing(id);
      },
    },
    writesEnabled: ETSY_WRITES_ENABLED,
    now: () => new Date(),
  };
}

// --- Onizleme -------------------------------------------------------------------------------

export type DeletePreview = {
  kind: TrashKind;
  items: { id: string; label: string }[];
  counts: Counts;
  /** delete = silinecek uygulama ilanlari; modify = tasarim silinince degisecek ilanlar */
  listingsAction: "delete" | "modify";
  listings: ListingBrief[];
  /** Listede gosterilmeyen fazlalik */
  listingsHidden: number;
  importedListings: number;
  /** Etsy'de bir ilana bagli silinecek uygulama ilani sayisi (taslak silme onerilir) */
  etsyLinked: number;
  driveItems: number;
  becomesSku: boolean;
  warnings: string[];
  confirm: ConfirmRequirement;
  /** Tek bolum siliniyorsa adi */
  sectionName: string | null;
};

const LIST_LIMIT = 30;

export function previewFromPlan(plan: Plan, itemCount: number): DeletePreview {
  const counts = countsOf(plan.snapshot);
  const modify = plan.kind === "design";
  const listings = plan.appListings;
  const sectionName = plan.kind === "section" && plan.items.length === 1 ? plan.items[0].label : null;
  const effectiveKind = plan.becomesSku ? "sku" : plan.kind;
  return {
    kind: effectiveKind,
    items: plan.items,
    counts,
    listingsAction: modify ? "modify" : "delete",
    listings: listings.slice(0, LIST_LIMIT),
    listingsHidden: Math.max(0, listings.length - LIST_LIMIT),
    importedListings: plan.importedListings.length,
    etsyLinked: modify ? 0 : plan.etsyCandidates.length,
    driveItems: plan.driveFileIds.length + plan.driveFolderIds.length,
    becomesSku: plan.becomesSku,
    warnings: [
      ...plan.warnings,
      ...(plan.becomesSku ? ["Deleting the last design will delete this SKU."] : []),
    ],
    confirm: confirmationRequirement({ kind: effectiveKind, itemCount, sectionName }),
    sectionName,
  };
}

export async function previewDelete(req: DeleteRequest): Promise<DeletePreview> {
  const plan = await buildPlan(prisma, req);
  return previewFromPlan(plan, req.ids.length);
}

// --- Silme ----------------------------------------------------------------------------------

export type DeleteOutcome = {
  entryId: string;
  label: string;
  counts: Counts;
  etsyDeleted: number;
  /** Etsy'de taslak olmadigi/silinemedigi icin yerelde korunan ilanlar */
  skipped: { title: string; reason: string }[];
  warnings: string[];
  becameSku: boolean;
};

/** Etsy'de silinen taslaklari yerelde "hic gonderilmemis" yapar (islem yarida kalirsa kimlikler bosta kalmasin). */
async function clearDeletedEtsyIds(listingIds: string[]): Promise<void> {
  if (listingIds.length === 0) return;
  await prisma.listing
    .updateMany({
      where: { id: { in: listingIds } },
      data: { etsyListingId: null, etsyCreatedAt: null, syncStatus: "local", syncError: null, lastSyncedAt: null, state: "draft" },
    })
    .catch(() => undefined);
}

export async function deleteToTrash(
  req: DeleteRequest,
  opts: { deleteEtsyDrafts: boolean },
  ports: Ports = realPorts(),
): Promise<DeleteOutcome> {
  const { allShops } = await getBusinessScope();
  if (allShops && (opts.deleteEtsyDrafts || req.kind === "listing" || req.kind === "generatedMockup")) {
    throw new TrashError(await tr("shops.choose"));
  }
  const first = await buildPlan(prisma, req);
  for(const kind of ["Section","ListingProfile","LibraryMockup","SkuDesign","SkuFile"] as const){
    const ids=rowsOf(first.snapshot,kind).map(row=>String(row.id));
    if(ids.length && await prisma.resourceGrant.count({where:{kind,resourceId:{in:ids}}})){
      throw new TrashError("Shared resource. Review affected shops and remove its links in Shared Library first.");
    }
  }
  let etsyDeleted: DraftCandidate[] = [];
  let skipped: DraftSkip[] = [];
  if (opts.deleteEtsyDrafts && first.etsyCandidates.length > 0) {
    const r = await deleteEtsyDrafts(first.etsyCandidates, ports.etsy, ports.writesEnabled);
    etsyDeleted = r.deleted;
    skipped = r.skipped;
  }
  const keep = new Set(skipped.map((s) => s.candidate.listingId));

  let entry: { id: string };
  let plan: Plan;
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const p = await buildPlan(tx, req, keep);
        for(const kind of ["Section","ListingProfile","LibraryMockup","SkuDesign","SkuFile"] as const){
          const ids=rowsOf(p.snapshot,kind).map(row=>String(row.id));
          if(ids.length && await tx.resourceGrant.count({where:{kind,resourceId:{in:ids}}}))throw new TrashError("Resource is shared");
        }
        const inPlan = new Set(rowsOf(p.snapshot, "Listing").map((r) => String(r.id)));
        const draftsDeleted = etsyDeleted.filter((d) => inPlan.has(d.listingId));
        const now = ports.now();
        const created = await tx.trashEntry.create({
          data: {
            kind: p.kind,
            label: p.label.slice(0, 300),
            summary: JSON.stringify(countsOf(p.snapshot)),
            snapshot: serializeSnapshot(p.snapshot),
            driveFileIds: JSON.stringify(p.driveFileIds),
            driveFolderIds: JSON.stringify(p.driveFolderIds),
            etsyDraftsDeleted: JSON.stringify(draftsDeleted.map((d) => ({ listingId: d.listingId, etsyListingId: d.etsyListingId }))),
            deletedAt: now,
            expiresAt: expiresAtFrom(now),
          },
          select: { id: true },
        });
        await applyDelete(tx, p);
        return { created, p };
      },
      { timeout: 120_000, maxWait: 20_000 },
    );
    entry = result.created;
    plan = result.p;
  } catch (err) {
    await clearDeletedEtsyIds(etsyDeleted.map((d) => d.listingId));
    throw err;
  }

  const warnings: string[] = [...plan.warnings];
  for (const s of skipped) warnings.push(`"${s.candidate.title}" yerelde korundu: ${s.reason}`);

  // Drive: klasorler ve dosyalar COPE tasinir (kalici silme yok). Hatalar uyari olarak doner.
  if (plan.driveFolderIds.length + plan.driveFileIds.length > 0) {
    if (!(await ports.drive.connected())) {
      warnings.push("Drive disconnected. Files remain in Drive.");
    } else {
      const ids = [...plan.driveFolderIds, ...plan.driveFileIds];
      let failed = 0;
      await mapLimit(ids, 4, async (id) => {
        try {
          await ports.drive.trash(id);
        } catch {
          failed++;
        }
      });
      if (failed > 0) warnings.push(`Deletion complete. Could not trash ${failed} Drive items.`);
    }
  }

  if (plan.exec.designRenumber) {
    const r = plan.exec.designRenumber;
    try {
      const remaining = await prisma.skuDesign.findMany({
        where: { skuId: r.skuId },
        orderBy: { number: "asc" },
        include: { files: { select: { id: true, role: true, fileName: true, driveFileId: true } } },
      });
      warnings.push(...(await applyNumbering(r.skuCode, remaining)));
      await refreshSku(r.skuId);
    } catch (err) {
      warnings.push(`Could not rename remaining designs in Drive: ${describe(err)}`);
    }
    for (const m of plan.exec.mockupRenames) {
      if (!m.driveFileId) continue;
      try {
        await ports.drive.rename(m.driveFileId, m.fileName);
      } catch {
        warnings.push(`Could not rename "${m.fileName}" in Drive.`);
      }
    }
  }

  const outcome: DeleteOutcome = {
    entryId: entry.id,
    label: plan.label,
    counts: countsOf(plan.snapshot),
    etsyDeleted: etsyDeleted.filter((d) => rowsOf(plan.snapshot, "Listing").some((r) => r.id === d.listingId)).length,
    skipped: skipped.map((s) => ({ title: s.candidate.title, reason: s.reason })),
    warnings,
    becameSku: plan.becomesSku,
  };
  await logActivity({
    action: "trash.delete",
    entityType: "trash",
    entityId: entry.id,
    label: `Moved to trash: ${plan.label}`,
    details: { kind: plan.kind, ...outcome.counts, etsyDrafts: outcome.etsyDeleted, skipped: outcome.skipped.length },
    level: outcome.skipped.length > 0 || warnings.length > 0 ? "warn" : "info",
  });
  return outcome;
}

// --- Liste / temizlik -----------------------------------------------------------------------

export type TrashItemDTO = {
  shopRecordId: string;
  id: string;
  kind: TrashKind;
  label: string;
  counts: Counts;
  deletedAt: string;
  expiresAt: string;
  daysLeft: number;
  etsyDraftsDeleted: number;
  driveItems: number;
};

export async function listTrash(now: Date = new Date()): Promise<TrashItemDTO[]> {
  const rows = await prisma.trashEntry.findMany({
    orderBy: { deletedAt: "desc" },
    select: { shopRecordId: true, id: true, kind: true, label: true, summary: true, deletedAt: true, expiresAt: true, etsyDraftsDeleted: true, driveFileIds: true, driveFolderIds: true },
  });
  return rows.map((r) => ({
    id: r.id,
    shopRecordId: r.shopRecordId,
    kind: r.kind as TrashKind,
    label: r.label,
    counts: { ...countsOf({ version: 1, rows: {}, patches: [], meta: {} }), ...(safeObject(r.summary) as Partial<Counts>) },
    deletedAt: r.deletedAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    daysLeft: daysLeft(r.expiresAt, now),
    etsyDraftsDeleted: parseJsonList(r.etsyDraftsDeleted).length,
    driveItems: parseJsonList(r.driveFileIds).length + parseJsonList(r.driveFolderIds).length,
  }));
}

function safeObject(json: string): object {
  try {
    const v = JSON.parse(json);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** Suresi dolan kayitlari kalici siler (Drive dosyalarina DOKUNULMAZ; Google 30 gun sonra kendisi temizler). */
export async function purgeExpired(now: Date = new Date()): Promise<number> {
  const { shopRecordId } = await getBusinessScope();
  const res = await prisma.trashEntry.deleteMany({ where: { AND: [{ shopRecordId: shopRecordId ?? "" }], expiresAt: { lte: now } } });
  if (res.count > 0) {
    await logActivity({ action: "trash.purge", entityType: "trash", label: `Permanently deleted ${res.count} expired records`, details: { count: res.count, kind: "expired" } });
  }
  return res.count;
}

export async function purgeEntry(id: string): Promise<boolean> {
  if ((await getBusinessScope()).allShops) return false;
  const entry = await prisma.trashEntry.findUnique({ where: { id }, select: { label: true, kind: true } });
  const res = await prisma.trashEntry.deleteMany({ where: { id } });
  if (res.count > 0) {
    await logActivity({ action: "trash.purge", entityType: "trash", entityId: id, label: `Permanently deleted: ${entry?.label ?? "records"}`, details: { count: 1, kind: entry?.kind ?? null } });
  }
  return res.count > 0;
}

export async function emptyTrash(): Promise<number> {
  if ((await getBusinessScope()).allShops) throw new TrashError(await tr("shops.choose"));
  const res = await prisma.trashEntry.deleteMany({});
  if (res.count > 0) {
    await logActivity({ action: "trash.purge", entityType: "trash", label: `Trash emptied (${res.count} records permanently deleted)`, details: { count: res.count, kind: "empty" } });
  }
  return res.count;
}

// --- Geri yukleme ---------------------------------------------------------------------------

async function existingIdSet(db: Db, table: TableName, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const delegate = db[DELEGATE[table] as "listing"];
  for (const part of chunk(ids, 400)) {
    const rows = (await delegate.findMany({ where: { id: { in: part } }, select: { id: true } })) as { id: string }[];
    for (const r of rows) out.add(r.id);
  }
  return out;
}

const s = (v: unknown): string => (v == null ? "" : String(v));
const uniqStr = (a: unknown[]): string[] => [...new Set(a.filter((x) => x != null && x !== "").map(String))];

/** Geri yukleme cakismalarini hesaplamak icin veritabani durumunu okur (islemin icinde calisir). */
export async function loadRestoreState(db: Db, snap: Snapshot, kind: TrashKind): Promise<RestoreState> {
  const st = emptyRestoreState();
  for (const t of TABLE_ORDER) {
    const ids = rowsOf(snap, t).map((r) => s(r.id));
    if (ids.length > 0) st.existingIds[t] = await existingIdSet(db, t, ids);
  }

  const sections = rowsOf(snap, "Section");
  if (sections.length > 0) {
    const found = await db.section.findMany({
      where: {
        OR: [
          { name: { in: uniqStr(sections.map((r) => r.name)) } },
          { code: { in: uniqStr(sections.map((r) => r.code)) } },
          { etsySectionId: { in: uniqStr(sections.map((r) => r.etsySectionId)) } },
        ],
      },
      select: { name: true, code: true, etsySectionId: true },
    });
    for (const f of found) {
      st.sectionNames.add(f.name);
      st.sectionCodes.add(f.code);
      if (f.etsySectionId) st.sectionEtsyIds.add(f.etsySectionId);
    }
  }

  const profiles = rowsOf(snap, "ListingProfile");
  if (profiles.length > 0) {
    const found = await db.listingProfile.findMany({ where: { name: { in: uniqStr(profiles.map((r) => r.name)) } }, select: { name: true } });
    for (const f of found) st.profileNames.add(f.name);
  }

  const skus = rowsOf(snap, "Sku");
  if (skus.length > 0) {
    const found = await db.sku.findMany({
      where: { OR: [{ code: { in: uniqStr(skus.map((r) => r.code)) } }, { sectionId: { in: uniqStr(skus.map((r) => r.sectionId)) } }] },
      select: { code: true, sectionId: true, number: true },
    });
    const wanted = new Set(skus.map((r) => `${s(r.sectionId)}:${s(r.number)}`));
    const codes = new Set(skus.map((r) => s(r.code)));
    for (const f of found) {
      if (codes.has(f.code)) st.skuCodes.add(f.code);
      const key = `${f.sectionId}:${f.number}`;
      if (wanted.has(key)) st.skuNumberKeys.add(key);
      (st.sectionSkuNumbers[f.sectionId] ??= []).push(f.number);
    }
  }

  const listings = rowsOf(snap, "Listing");
  if (listings.length > 0) {
    const etsyIds = uniqStr(listings.map((r) => r.etsyListingId));
    if (etsyIds.length > 0) {
      for (const f of await db.listing.findMany({ where: { etsyListingId: { in: etsyIds } }, select: { etsyListingId: true } })) {
        if (f.etsyListingId) st.listingEtsyIds.add(f.etsyListingId);
      }
    }
    const skuIds = uniqStr(listings.map((r) => r.skuId));
    const profileIds = uniqStr(listings.map((r) => r.profileId));
    if (skuIds.length > 0 && profileIds.length > 0) {
      for (const f of await db.listing.findMany({ where: { skuId: { in: skuIds }, profileId: { in: profileIds } }, select: { skuId: true, profileId: true } })) {
        st.listingSkuProfileKeys.add(`${f.skuId}:${f.profileId}`);
      }
    }
  }

  const refSections = uniqStr([...skus.map((r) => r.sectionId), ...listings.map((r) => r.sectionId)]);
  const refSkus = uniqStr([
    ...rowsOf(snap, "SkuDesign").map((r) => r.skuId),
    ...rowsOf(snap, "SkuFile").map((r) => r.skuId),
    ...rowsOf(snap, "GeneratedMockup").map((r) => r.skuId),
    ...listings.map((r) => r.skuId),
    snap.meta.designSkuId,
  ]);
  const refProfiles = uniqStr([
    ...rowsOf(snap, "GeneratedMockup").map((r) => r.profileId),
    ...rowsOf(snap, "ProfileMedia").map((r) => r.profileId),
    ...rowsOf(snap, "BlankMockup").map((r) => r.profileId),
    ...rowsOf(snap, "ProfileMockupLink").map((r) => r.profileId),
    ...listings.map((r) => r.profileId),
  ]);
  if (refSections.length > 0) {
    for (const f of await db.section.findMany({ where: { id: { in: refSections } }, select: { id: true, code: true } })) {
      st.sectionIds.add(f.id);
      st.sectionCodeById[f.id] = f.code;
    }
  }
  if (refSkus.length > 0) for (const f of await db.sku.findMany({ where: { id: { in: refSkus } }, select: { id: true } })) st.skuIds.add(f.id);
  if (refProfiles.length > 0) for (const f of await db.listingProfile.findMany({ where: { id: { in: refProfiles } }, select: { id: true } })) st.profileIds.add(f.id);

  const driveIds = uniqStr([
    ...rowsOf(snap, "SkuFile").map((r) => r.driveFileId),
    ...rowsOf(snap, "GeneratedMockup").map((r) => r.driveFileId),
    ...rowsOf(snap, "ProfileMedia").map((r) => r.driveFileId),
    ...rowsOf(snap, "BlankMockup").map((r) => r.driveFileId),
    ...rowsOf(snap, "LibraryMockup").map((r) => r.driveFileId),
  ]);
  if (driveIds.length > 0) {
    const w = { driveFileId: { in: driveIds } };
    const sel = { select: { driveFileId: true } } as const;
    const found = [
      ...(await db.skuFile.findMany({ where: w, ...sel })),
      ...(await db.generatedMockup.findMany({ where: w, ...sel })),
      ...(await db.profileMedia.findMany({ where: w, ...sel })),
      ...(await db.blankMockup.findMany({ where: w, ...sel })),
      ...(await db.libraryMockup.findMany({ where: w, ...sel })),
    ];
    for (const f of found) if (f.driveFileId) st.driveFileIdsTaken.add(f.driveFileId);
  }

  const libRows = rowsOf(snap, "LibraryMockup");
  if (libRows.length > 0) {
    const colorIds = uniqStr(libRows.map((r) => r.colorId));
    const names = uniqStr((snap.meta.mockupColors ?? []).map((c) => c.name));
    const found = await db.mockupColor.findMany({ select: { id: true, name: true } });
    const wantedNames = new Set(names.map((n) => n.toLocaleLowerCase("tr")));
    for (const f of found) {
      if (colorIds.includes(f.id)) st.mockupColorIds.add(f.id);
      if (wantedNames.has(f.name.toLocaleLowerCase("tr"))) st.mockupColorByName[f.name.toLocaleLowerCase("tr")] = f.id;
    }
  }
  const linkedLibIds = uniqStr(rowsOf(snap, "ProfileMockupLink").map((r) => r.libraryMockupId));
  if (linkedLibIds.length > 0) {
    for (const f of await db.libraryMockup.findMany({ where: { id: { in: linkedLibIds } }, select: { id: true } })) st.libraryMockupIds.add(f.id);
  }

  const imageListingIds = uniqStr(rowsOf(snap, "ListingImage").map((r) => r.listingId));
  if (imageListingIds.length > 0) {
    for (const f of await db.listing.findMany({ where: { id: { in: imageListingIds } }, select: { id: true } })) st.listingIds.add(f.id);
    if (kind === "design" || kind === "generatedMockup") {
      const grouped = await db.listingImage.groupBy({ by: ["listingId"], where: { listingId: { in: imageListingIds } }, _max: { rank: true } });
      for (const g of grouped) st.imageMaxRank[g.listingId] = g._max.rank ?? 0;
    }
  }
  return st;
}

async function insertSnapshot(db: Db, snap: Snapshot): Promise<void> {
  for (const c of snap.meta.createColors ?? []) await db.mockupColor.create({ data: c });
  for (const table of TABLE_ORDER) {
    const rows = rowsOf(snap, table);
    if (rows.length === 0) continue;
    const delegate = db[DELEGATE[table] as "listing"];
    for (const part of chunk(rows, 100)) await delegate.createMany({ data: part as never });
  }
}

async function applyPatches(db: Db, snap: Snapshot): Promise<void> {
  for (const p of snap.patches) {
    const target =
      p.field === "skuId"
        ? await db.sku.count({ where: { id: p.value } })
        : p.field === "sectionId"
          ? await db.section.count({ where: { id: p.value } })
          : await db.listingProfile.count({ where: { id: p.value } });
    if (target === 0) continue;
    for (const part of chunk(p.ids, 400)) {
      await db.listing.updateMany({ where: { id: { in: part }, [p.field]: null }, data: { [p.field]: p.value } });
    }
  }
}

export type RestoreOutcome = { label: string; kind: TrashKind; warnings: string[] };

export async function restoreEntry(id: string, ports: Ports = realPorts()): Promise<RestoreOutcome> {
  const entry = await prisma.trashEntry.findUnique({ where: { id } });
  if (!entry) throw new TrashError("Record missing. It may have expired or already been restored.");
  const { shopRecordId, allShops } = await getBusinessScope();
  if ((entry.shopRecordId || null) !== shopRecordId || allShops) throw new TrashError(await tr("shops.choose"));
  const kind = entry.kind as TrashKind;
  let snapshot: Snapshot;
  try {
    snapshot = parseSnapshot(entry.snapshot);
  } catch {
    throw new TrashError("Unreadable trash record. Cannot restore.");
  }
  const etsyDeleted = new Set(parseJsonList<{ listingId: string }>(entry.etsyDraftsDeleted).map((d) => d.listingId));
  const warnings: string[] = [];
  const renames: { driveFileId: string; name: string }[] = [];
  let designRestore: { skuId: string; skuCode: string } | null = null;

  await prisma.$transaction(
    async (tx) => {
      let snap = snapshot;
      if (kind === "design") {
        const skuId = snap.meta.designSkuId;
        const sku = skuId ? await tx.sku.findUnique({ where: { id: skuId }, include: { designs: { select: { number: true } } } }) : null;
        if (!sku) throw new TrashError("Restore the SKU from trash first.");
        const next = sku.designs.reduce((m, d) => Math.max(m, d.number), 0) + 1;
        if (sku.designs.length >= MAX_DESIGNS_PER_SKU) throw new TrashError(`Up to ${MAX_DESIGNS_PER_SKU} designs per SKU.`);
        const before = new Map<string, string>();
        for (const t of ["SkuFile", "GeneratedMockup"] as const) for (const r of rowsOf(snap, t)) before.set(`${t}:${s(r.id)}`, s(r.fileName));
        snap = remapDesignSnapshot(snap, next, sku.code);
        for (const t of ["SkuFile", "GeneratedMockup"] as const) {
          for (const r of rowsOf(snap, t)) {
            if (r.driveFileId && before.get(`${t}:${s(r.id)}`) !== s(r.fileName)) renames.push({ driveFileId: s(r.driveFileId), name: s(r.fileName) });
          }
        }
        designRestore = { skuId: sku.id, skuCode: sku.code };
      }

      const state = await loadRestoreState(tx, snap, kind);
      const result = resolveRestore(kind, snap, state, etsyDeleted);
      if (!result.ok) throw new TrashError(result.error);
      warnings.push(...result.warnings);

      await insertSnapshot(tx, result.snapshot);
      await applyPatches(tx, result.snapshot);

      if (kind === "design" && designRestore) {
        const count = await tx.skuDesign.count({ where: { skuId: designRestore.skuId } });
        const listings = await tx.listing.findMany({ where: { skuId: designRestore.skuId, origin: { not: "imported" } } });
        for (const l of listings) {
          const json = adjustDesignQuestionJson(l.personalization, count, { addIfMissing: count === 2 });
          if (json !== null) {
            await tx.listing.update({ where: { id: l.id }, data: { personalization: json, ...(l.syncStatus === "synced" ? { syncStatus: "dirty" } : {}) } });
          }
        }
        const restoredImages = new Set(rowsOf(result.snapshot, "ListingImage").map((r) => s(r.listingId)));
        if (restoredImages.size > 0) {
          await tx.listing.updateMany({ where: { id: { in: [...restoredImages] }, syncStatus: "synced" }, data: { syncStatus: "dirty" } });
        }
      } else if (kind === "generatedMockup") {
        const restoredImages = new Set(rowsOf(result.snapshot, "ListingImage").map((r) => s(r.listingId)));
        if (restoredImages.size > 0) {
          await tx.listing.updateMany({ where: { id: { in: [...restoredImages] }, syncStatus: "synced" }, data: { syncStatus: "dirty" } });
        }
      }
      await tx.trashEntry.delete({ where: { id } });
    },
    { timeout: 120_000, maxWait: 20_000 },
  );

  // Drive: klasorler once, sonra dosyalar geri alinir (hatalar uyari)
  const folderIds = parseJsonList<string>(entry.driveFolderIds);
  const fileIds = parseJsonList<string>(entry.driveFileIds);
  if (folderIds.length + fileIds.length > 0) {
    if (!(await ports.drive.connected())) {
      warnings.push("Drive disconnected. Restore files manually from Drive trash.");
    } else {
      let failed = 0;
      for (const f of folderIds) {
        try {
          await ports.drive.untrash(f);
        } catch {
          failed++;
        }
      }
      await mapLimit(fileIds, 4, async (f) => {
        try {
          await ports.drive.untrash(f);
        } catch {
          failed++;
        }
      });
      if (failed > 0) warnings.push(`Restore ${failed} items manually from Drive trash.`);
    }
  }
  if (renames.length > 0) {
    for (const r of renames) {
      try {
        await ports.drive.rename(r.driveFileId, r.name);
      } catch {
        warnings.push(`Could not rename "${r.name}" in Drive.`);
      }
    }
  }
  if (designRestore) {
    try {
      await refreshSku((designRestore as { skuId: string }).skuId);
    } catch {
      // turev alanlar bir sonraki duzenlemede yenilenir
    }
  }
  await logActivity({
    action: "trash.restore",
    entityType: "trash",
    entityId: id,
    label: `Restored: ${entry.label}`,
    details: { kind, warnings: warnings.length },
    level: warnings.length > 0 ? "warn" : "info",
  });
  return { label: entry.label, kind, warnings };
}

export type { Row };
