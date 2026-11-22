import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { adjustDesignQuestionJson, newNumbers, renumberMockupFileName } from "./design-sync";
import {
  DELEGATE,
  KIND_LABELS,
  TABLE_ORDER,
  addPatch,
  addRows,
  emptySnapshot,
  rowsOf,
  type Row,
  type Snapshot,
  type TrashKind,
} from "./model";
import type { DraftCandidate } from "./etsy-drafts";

export type Db = Prisma.TransactionClient;

export type DeleteRequest = { kind: TrashKind; ids: string[] };

export type ListingBrief = {
  id: string;
  title: string;
  sku: string | null;
  origin: "app" | "imported";
  /** Etsy'de bir ilana bagli mi */
  onEtsy: boolean;
  syncStatus: string;
};

export type Exec = {
  /** Gorseli silinen ilanlar: kalan gorsellerin sirasi 1..n yapilir */
  rerankListingIds: string[];
  /** Kisisellestirme JSON'u guncellenecek ilanlar */
  personalization: { listingId: string; json: string }[];
  /** Yayinda ("synced") olanlar "dirty" yapilir */
  dirtyListingIds: string[];
  /** Kalan tasarimlarin mockup satirlari: yeni numara/ad */
  mockupRenames: { id: string; designNumber: number; fileName: string; driveFileId: string | null }[];
  /** Tasarim silinince kalanlar yeniden numaralanir (Drive adlari dahil) */
  designRenumber: { skuId: string; skuCode: string; remainingIds: string[] } | null;
};

export type Plan = {
  kind: TrashKind;
  label: string;
  /** Kullaniciya gosterilen ogeler */
  items: { id: string; label: string }[];
  snapshot: Snapshot;
  driveFileIds: string[];
  driveFolderIds: string[];
  etsyCandidates: DraftCandidate[];
  appListings: ListingBrief[];
  importedListings: ListingBrief[];
  /** Etsy'de taslak olmadigi icin korunan yerel ilanlar */
  keptListings: ListingBrief[];
  /** Son tasarim silinince islem SKU silmeye donusur */
  becomesSku: boolean;
  warnings: string[];
  exec: Exec;
};

const emptyExec = (): Exec => ({ rerankListingIds: [], personalization: [], dirtyListingIds: [], mockupRenames: [], designRenumber: null });

export class TrashError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrashError";
  }
}

export function chunk<T>(arr: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

const asRows = (v: unknown[]): Row[] => v as Row[];

function brief(l: { id: string; title: string; sku: string | null; origin: string; etsyListingId: string | null; syncStatus: string }): ListingBrief {
  return {
    id: l.id,
    title: l.title,
    sku: l.sku,
    origin: l.origin === "imported" ? "imported" : "app",
    onEtsy: Boolean(l.etsyListingId),
    syncStatus: l.syncStatus,
  };
}

type ListingRow = Awaited<ReturnType<Db["listing"]["findMany"]>>[number];

/**
 * Silinecek ilanlari ayirir: app (korunmayan) = silinir; imported + korunan = yalnizca baglantisi kopar (parent turlerinde)
 * ya da yerelde kalir/kaldirilir (listing turunde).
 */
function splitListings(rows: ListingRow[], keep: ReadonlySet<string>) {
  const del: ListingRow[] = [];
  const imported: ListingRow[] = [];
  const kept: ListingRow[] = [];
  for (const l of rows) {
    if (l.origin === "imported") imported.push(l);
    else if (keep.has(l.id)) kept.push(l);
    else del.push(l);
  }
  return { del, imported, kept };
}

function etsyCandidatesOf(del: ListingRow[]): DraftCandidate[] {
  return del
    .filter((l) => l.origin === "app" && l.etsyListingId && l.etsyCreatedAt)
    .map((l) => ({ listingId: l.id, etsyListingId: l.etsyListingId!, title: l.title }));
}

async function addListingGraph(db: Db, snap: Snapshot, del: ListingRow[]): Promise<void> {
  addRows(snap, "Listing", asRows(del));
  const ids = del.map((l) => l.id);
  for (const part of chunk(ids, 400)) {
    addRows(snap, "ListingImage", asRows(await db.listingImage.findMany({ where: { listingId: { in: part } } })));
    addRows(snap, "ListingVariation", asRows(await db.listingVariation.findMany({ where: { listingId: { in: part } } })));
  }
}

function labelFor(kind: TrashKind, names: string[]): string {
  if (names.length === 1) return names[0];
  const shown = names.slice(0, 3).join(", ");
  return `${names.length} ${KIND_LABELS[kind].toLocaleLowerCase("tr-TR")}${names.length > 3 ? ` (${shown}…)` : ` (${shown})`}`;
}

function uploadedDriveIds(rows: { driveFileId: string | null; status?: string }[]): string[] {
  return rows.filter((r) => r.driveFileId && r.status !== "trashed").map((r) => r.driveFileId!);
}

const uniq = <T,>(a: T[]): T[] => [...new Set(a)];

// --- Plan kurucular -------------------------------------------------------------------------

async function planListings(db: Db, ids: string[], keep: ReadonlySet<string>): Promise<Plan> {
  const rows = await db.listing.findMany({ where: { id: { in: ids } } });
  if (rows.length === 0) throw new TrashError("İlan bulunamadı.");
  const { del, imported, kept } = splitListings(rows, keep);
  const snap = emptySnapshot();
  // Listing turunde "imported" ilanlar da yerelden kaldirilir (cop kutusuna gider); korunan app ilanlari yerinde kalir.
  const toRemove = [...del, ...imported];
  await addListingGraph(db, snap, toRemove);
  return {
    kind: "listing",
    label: labelFor("listing", rows.map((l) => l.title)),
    items: rows.map((l) => ({ id: l.id, label: l.title })),
    snapshot: snap,
    driveFileIds: [],
    driveFolderIds: [],
    etsyCandidates: etsyCandidatesOf(del),
    appListings: del.map(brief),
    importedListings: imported.map(brief),
    keptListings: kept.map(brief),
    becomesSku: false,
    warnings: [],
    exec: emptyExec(),
  };
}

/** SKU'lara bagli her seyi (tasarim, dosya, mockup, ilanlar) toplar. Bolum ve SKU turleri ortak kullanir. */
async function collectSkus(
  db: Db,
  snap: Snapshot,
  skuIds: string[],
  extraListingWhere: Prisma.ListingWhereInput | null,
  keep: ReadonlySet<string>,
  unlink: { sectionIds: ReadonlySet<string> | null },
) {
  const designs = await db.skuDesign.findMany({ where: { skuId: { in: skuIds } } });
  const files = await db.skuFile.findMany({ where: { skuId: { in: skuIds } } });
  const gms = await db.generatedMockup.findMany({ where: { skuId: { in: skuIds } } });
  addRows(snap, "SkuDesign", asRows(designs));
  addRows(snap, "SkuFile", asRows(files));
  addRows(snap, "GeneratedMockup", asRows(gms));

  const or: Prisma.ListingWhereInput[] = [{ skuId: { in: skuIds } }];
  if (extraListingWhere) or.push(extraListingWhere);
  const listings = await db.listing.findMany({ where: { OR: or } });
  const { del, imported, kept } = splitListings(listings, keep);
  await addListingGraph(db, snap, del);
  const skuSet = new Set(skuIds);
  for (const l of [...imported, ...kept]) {
    if (l.skuId && skuSet.has(l.skuId)) addPatch(snap, "skuId", l.skuId, [l.id]);
    if (unlink.sectionIds && l.sectionId && unlink.sectionIds.has(l.sectionId)) addPatch(snap, "sectionId", l.sectionId, [l.id]);
  }
  return { designs, files, gms, del, imported, kept };
}

async function planSkus(db: Db, ids: string[], keep: ReadonlySet<string>, becomesSku = false): Promise<Plan> {
  const skus = await db.sku.findMany({ where: { id: { in: ids } } });
  if (skus.length === 0) throw new TrashError("SKU bulunamadı.");
  const snap = emptySnapshot();
  addRows(snap, "Sku", asRows(skus));
  const g = await collectSkus(db, snap, skus.map((s) => s.id), null, keep, { sectionIds: null });
  const driveFolderIds: string[] = [];
  const driveFileIds: string[] = [];
  for (const s of skus) {
    if (s.driveFolderId) driveFolderIds.push(s.driveFolderId);
    else {
      driveFileIds.push(
        ...uploadedDriveIds(g.files.filter((f) => f.skuId === s.id)),
        ...uploadedDriveIds(g.gms.filter((m) => m.skuId === s.id)),
      );
    }
  }
  return {
    kind: "sku",
    label: labelFor("sku", skus.map((s) => s.code)),
    items: skus.map((s) => ({ id: s.id, label: s.code })),
    snapshot: snap,
    driveFileIds: uniq(driveFileIds),
    driveFolderIds: uniq(driveFolderIds),
    etsyCandidates: etsyCandidatesOf(g.del),
    appListings: g.del.map(brief),
    importedListings: g.imported.map(brief),
    keptListings: g.kept.map(brief),
    becomesSku,
    warnings: [],
    exec: emptyExec(),
  };
}

async function planSections(db: Db, ids: string[], keep: ReadonlySet<string>): Promise<Plan> {
  const sections = await db.section.findMany({ where: { id: { in: ids } } });
  if (sections.length === 0) throw new TrashError("Bölüm bulunamadı.");
  const snap = emptySnapshot();
  addRows(snap, "Section", asRows(sections));
  const skus = await db.sku.findMany({ where: { sectionId: { in: sections.map((s) => s.id) } } });
  addRows(snap, "Sku", asRows(skus));
  const sectionIds = new Set(sections.map((s) => s.id));
  const g = await collectSkus(db, snap, skus.map((s) => s.id), { sectionId: { in: [...sectionIds] } }, keep, { sectionIds });
  // collectSkus yalnizca SKU ilanlarini patch'ler; bolumde olup SKU'su olmayan imported ilanlari da tamamla.
  const driveFolderIds: string[] = [];
  const driveFileIds: string[] = [];
  for (const sec of sections) {
    if (sec.driveFolderId) {
      driveFolderIds.push(sec.driveFolderId);
      continue;
    }
    for (const s of skus.filter((x) => x.sectionId === sec.id)) {
      if (s.driveFolderId) driveFolderIds.push(s.driveFolderId);
      else {
        driveFileIds.push(
          ...uploadedDriveIds(g.files.filter((f) => f.skuId === s.id)),
          ...uploadedDriveIds(g.gms.filter((m) => m.skuId === s.id)),
        );
      }
    }
  }
  const warnings: string[] = [];
  if (sections.some((s) => s.etsySectionId)) warnings.push("Etsy'deki mağaza bölümü silinmez; yalnızca uygulamadaki kayıt silinir.");
  return {
    kind: "section",
    label: labelFor("section", sections.map((s) => s.name)),
    items: sections.map((s) => ({ id: s.id, label: s.name })),
    snapshot: snap,
    driveFileIds: uniq(driveFileIds),
    driveFolderIds: uniq(driveFolderIds),
    etsyCandidates: etsyCandidatesOf(g.del),
    appListings: g.del.map(brief),
    importedListings: g.imported.map(brief),
    keptListings: g.kept.map(brief),
    becomesSku: false,
    warnings,
    exec: emptyExec(),
  };
}

/** Mockup Drive dosyalarini kullanan APP ilan gorselleri: silinecekler + yan etkiler. */
async function imagesUsingFiles(db: Db, snap: Snapshot, exec: Exec, fileIds: string[], warnings: string[], skipListingIds: ReadonlySet<string>) {
  if (fileIds.length === 0) return;
  const images = await db.listingImage.findMany({
    where: { driveFileId: { in: fileIds } },
    include: { listing: { select: { origin: true, title: true, syncStatus: true } } },
  });
  const touched = new Map<string, string>();
  const importedTitles = new Set<string>();
  const remove: Row[] = [];
  for (const im of images) {
    if (skipListingIds.has(im.listingId)) continue;
    if (im.listing.origin === "imported") {
      importedTitles.add(im.listing.title);
      continue;
    }
    const { listing: _l, ...row } = im;
    void _l;
    remove.push(row as Row);
    touched.set(im.listingId, im.listing.syncStatus);
  }
  addRows(snap, "ListingImage", remove);
  exec.rerankListingIds.push(...touched.keys());
  exec.dirtyListingIds.push(...[...touched].filter(([, s]) => s === "synced").map(([id]) => id));
  for (const t of importedTitles) warnings.push(`İçe aktarılan ilan "${t}" değiştirilmedi; görseli ilanda kaldı.`);
}

async function planGeneratedMockups(db: Db, ids: string[]): Promise<Plan> {
  const gms = await db.generatedMockup.findMany({ where: { id: { in: ids } } });
  if (gms.length === 0) throw new TrashError("Mockup bulunamadı.");
  const snap = emptySnapshot();
  addRows(snap, "GeneratedMockup", asRows(gms));
  const exec = emptyExec();
  const warnings: string[] = [];
  const driveFileIds = uploadedDriveIds(gms);
  await imagesUsingFiles(db, snap, exec, driveFileIds, warnings, new Set());
  const appIds = uniq(rowsOf(snap, "ListingImage").map((r) => String(r.listingId)));
  const apps = appIds.length ? await db.listing.findMany({ where: { id: { in: appIds } } }) : [];
  return {
    kind: "generatedMockup",
    label: labelFor("generatedMockup", gms.map((g) => g.fileName)),
    items: gms.map((g) => ({ id: g.id, label: g.fileName })),
    snapshot: snap,
    driveFileIds: uniq(driveFileIds),
    driveFolderIds: [],
    etsyCandidates: [],
    appListings: apps.map(brief),
    importedListings: [],
    keptListings: [],
    becomesSku: false,
    warnings,
    exec,
  };
}

async function planDesign(db: Db, designId: string, keep: ReadonlySet<string>): Promise<Plan> {
  const design = await db.skuDesign.findUnique({ where: { id: designId } });
  if (!design) throw new TrashError("Tasarım bulunamadı.");
  const siblings = await db.skuDesign.findMany({ where: { skuId: design.skuId }, orderBy: { number: "asc" }, include: { files: true } });
  if (siblings.length <= 1) return planSkus(db, [design.skuId], keep, true);

  const sku = await db.sku.findUniqueOrThrow({ where: { id: design.skuId } });
  const snap = emptySnapshot();
  const exec = emptyExec();
  const warnings: string[] = [];
  const files = siblings.find((d) => d.id === designId)!.files;
  const gms = await db.generatedMockup.findMany({ where: { skuId: sku.id, designId } });
  addRows(snap, "SkuDesign", asRows([design]));
  addRows(snap, "SkuFile", asRows(files));
  addRows(snap, "GeneratedMockup", asRows(gms));
  snap.meta = { designSkuId: sku.id, designNumber: design.number };

  const mockupFiles = uploadedDriveIds(gms);
  await imagesUsingFiles(db, snap, exec, mockupFiles, warnings, new Set());

  const remaining = siblings.filter((d) => d.id !== designId);
  const nums = newNumbers(remaining.map((d) => d.id));
  exec.designRenumber = { skuId: sku.id, skuCode: sku.code, remainingIds: remaining.map((d) => d.id) };

  // Kalan tasarimlarin mockup satirlari yeni numaraya cekilir
  const others = await db.generatedMockup.findMany({ where: { skuId: sku.id, designId: { in: remaining.map((d) => d.id) } } });
  for (const m of others) {
    const n = nums.get(m.designId)!;
    if (n !== m.designNumber) {
      exec.mockupRenames.push({ id: m.id, designNumber: n, fileName: renumberMockupFileName(m.fileName, n), driveFileId: m.status === "uploaded" ? m.driveFileId : null });
    }
  }

  // Uygulama ilanlari: "Design" listesi kisalir; yayindakiler dirty
  const listings = await db.listing.findMany({ where: { skuId: sku.id } });
  const apps = listings.filter((l) => l.origin !== "imported");
  const imported = listings.filter((l) => l.origin === "imported");
  const affected = new Map<string, ListingRow>();
  for (const l of apps) {
    const json = adjustDesignQuestionJson(l.personalization, remaining.length);
    if (json !== null) {
      exec.personalization.push({ listingId: l.id, json });
      affected.set(l.id, l);
    }
  }
  for (const id of exec.rerankListingIds) {
    const l = apps.find((x) => x.id === id);
    if (l) affected.set(l.id, l);
  }
  for (const l of affected.values()) if (l.syncStatus === "synced") exec.dirtyListingIds.push(l.id);
  exec.dirtyListingIds = uniq(exec.dirtyListingIds);
  exec.rerankListingIds = uniq(exec.rerankListingIds);
  if (imported.length > 0) warnings.push(`${imported.length} içe aktarılmış ilan değiştirilmez.`);

  return {
    kind: "design",
    label: `${sku.code} - Tasarım ${design.number}`,
    items: [{ id: design.id, label: `${sku.code} - Tasarım ${design.number}` }],
    snapshot: snap,
    driveFileIds: uniq([...uploadedDriveIds(files), ...mockupFiles]),
    driveFolderIds: [],
    etsyCandidates: [],
    // Tasarim silinince etkilenen (degisecek) uygulama ilanlari
    appListings: [...affected.values()].map(brief),
    importedListings: imported.map(brief),
    keptListings: [],
    becomesSku: false,
    warnings,
    exec,
  };
}

async function planProfiles(db: Db, ids: string[]): Promise<Plan> {
  const profiles = await db.listingProfile.findMany({ where: { id: { in: ids } } });
  if (profiles.length === 0) throw new TrashError("Profil bulunamadı.");
  const pids = profiles.map((p) => p.id);
  const snap = emptySnapshot();
  addRows(snap, "ListingProfile", asRows(profiles));
  addRows(snap, "ProfileMedia", asRows(await db.profileMedia.findMany({ where: { profileId: { in: pids } } })));
  addRows(snap, "ProfileMockupLink", asRows(await db.profileMockupLink.findMany({ where: { profileId: { in: pids } } })));
  addRows(snap, "GeneratedMockup", asRows(await db.generatedMockup.findMany({ where: { profileId: { in: pids } } })));
  const listings = await db.listing.findMany({ where: { profileId: { in: pids } }, select: { id: true, profileId: true, origin: true, title: true, sku: true, etsyListingId: true, syncStatus: true } });
  for (const l of listings) addPatch(snap, "profileId", l.profileId!, [l.id]);
  return {
    kind: "profile",
    label: labelFor("profile", profiles.map((p) => p.name)),
    items: profiles.map((p) => ({ id: p.id, label: p.name })),
    snapshot: snap,
    driveFileIds: [],
    driveFolderIds: uniq(profiles.flatMap((p) => (p.driveFolderId ? [p.driveFolderId] : []))),
    etsyCandidates: [],
    appListings: [],
    importedListings: [],
    keptListings: listings.map((l) => brief(l)),
    becomesSku: false,
    warnings: listings.length > 0 ? [`${listings.length} ilan silinmez; yalnızca profil bağlantısı kaldırılır.`] : [],
    exec: emptyExec(),
  };
}

async function planMedia(db: Db, kind: "profileMedia" | "blankMockup", ids: string[]): Promise<Plan> {
  const rows =
    kind === "profileMedia"
      ? await db.profileMedia.findMany({ where: { id: { in: ids } } })
      : await db.libraryMockup.findMany({ where: { id: { in: ids } }, include: { color: true } });
  if (rows.length === 0) throw new TrashError("Dosya kaydı bulunamadı.");
  const snap = emptySnapshot();
  const warnings: string[] = [];
  if (kind === "profileMedia") {
    addRows(snap, "ProfileMedia", asRows(rows));
  } else {
    const lib = rows as (typeof rows[number] & { color?: { id: string; name: string; shade: string; rank: number } })[];
    addRows(snap, "LibraryMockup", asRows(lib.map(({ color: _color, ...r }) => (void _color, r))));
    const links = await db.profileMockupLink.findMany({ where: { libraryMockupId: { in: lib.map((r) => r.id) } } });
    addRows(snap, "ProfileMockupLink", asRows(links));
    const colorMap = new Map<string, { id: string; name: string; shade: string; rank: number }>();
    for (const r of lib) if (r.color) colorMap.set(r.color.id, { id: r.color.id, name: r.color.name, shade: r.color.shade, rank: r.color.rank });
    snap.meta.mockupColors = [...colorMap.values()];
    const profiles = new Set(links.map((l) => l.profileId)).size;
    if (links.length > 0) warnings.push(`${profiles} profilin bağlantısı kaldırılır (geri yüklenince bağlantılar da geri gelir).`);
  }
  const driveFileIds = uploadedDriveIds(rows.map((r) => ({ driveFileId: r.driveFileId })));
  return {
    kind,
    label: labelFor(kind, rows.map((r) => r.fileName)),
    items: rows.map((r) => ({ id: r.id, label: r.fileName })),
    snapshot: snap,
    driveFileIds: uniq(driveFileIds),
    driveFolderIds: [],
    etsyCandidates: [],
    appListings: [],
    importedListings: [],
    keptListings: [],
    becomesSku: false,
    warnings,
    exec: emptyExec(),
  };
}

export const MAX_DELETE_IDS = 500;

/** Silme istegi icin plan (veritabanina yazmaz). `keep`: Etsy'de taslak olmadigi icin korunacak yerel ilanlar. */
export async function buildPlan(db: Db, req: DeleteRequest, keep: ReadonlySet<string> = new Set()): Promise<Plan> {
  const ids = uniq(req.ids);
  if (ids.length === 0) throw new TrashError("Silinecek öğe seçilmedi.");
  if (ids.length > MAX_DELETE_IDS) throw new TrashError(`Bir seferde en fazla ${MAX_DELETE_IDS} öğe silinebilir.`);
  switch (req.kind) {
    case "listing":
      return planListings(db, ids, keep);
    case "sku":
      return planSkus(db, ids, keep);
    case "section":
      return planSections(db, ids, keep);
    case "design":
      if (ids.length !== 1) throw new TrashError("Tasarımlar tek tek silinir.");
      return planDesign(db, ids[0], keep);
    case "generatedMockup":
      return planGeneratedMockups(db, ids);
    case "profile":
      return planProfiles(db, ids);
    case "profileMedia":
    case "blankMockup":
      return planMedia(db, req.kind, ids);
  }
}

// --- Uygulama (silme) -----------------------------------------------------------------------

/** Snapshot'taki her satir silinir (FK'nin tersi sirayla); baglari kopanlar null'lanir; yan etkiler uygulanir. */
export async function applyDelete(db: Db, plan: Plan): Promise<void> {
  const { snapshot, exec } = plan;
  for (const p of snapshot.patches) {
    for (const part of chunk(p.ids, 400)) {
      await db.listing.updateMany({ where: { id: { in: part } }, data: { [p.field]: null } });
    }
  }
  for (const table of [...TABLE_ORDER].reverse()) {
    const ids = rowsOf(snapshot, table).map((r) => String(r.id));
    const delegate = db[DELEGATE[table] as "listing"];
    for (const part of chunk(ids, 400)) await delegate.deleteMany({ where: { id: { in: part } } });
  }
  for (const listingId of exec.rerankListingIds) {
    const rest = await db.listingImage.findMany({ where: { listingId }, orderBy: { rank: "asc" }, select: { id: true, rank: true } });
    for (let i = 0; i < rest.length; i++) {
      if (rest[i].rank !== i + 1) await db.listingImage.update({ where: { id: rest[i].id }, data: { rank: i + 1 } });
    }
  }
  for (const p of exec.personalization) await db.listing.update({ where: { id: p.listingId }, data: { personalization: p.json } });
  if (exec.dirtyListingIds.length > 0) {
    await db.listing.updateMany({ where: { id: { in: exec.dirtyListingIds }, syncStatus: "synced" }, data: { syncStatus: "dirty" } });
  }
  for (const m of exec.mockupRenames) {
    await db.generatedMockup.update({ where: { id: m.id }, data: { designNumber: m.designNumber, fileName: m.fileName } });
  }
}
