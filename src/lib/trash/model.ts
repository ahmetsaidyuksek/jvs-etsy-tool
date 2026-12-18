// Cop kutusu ("Trash") modelinin SAF (veritabanisiz) kismi: tur listesi, FK sirasi, snapshot bicimi,
// serilestirme ve ozet sayimlari. "server-only" icermez; testlenebilir.

export const TRASH_RETENTION_DAYS = 30;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const TRASH_KINDS = ["section", "sku", "design", "listing", "generatedMockup", "profile", "profileMedia", "blankMockup"] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];

export const KIND_LABELS: Record<TrashKind, string> = {
  section: "Section",
  sku: "SKU",
  design: "Design",
  listing: "Listing",
  generatedMockup: "Generated mockup",
  profile: "the profile",
  profileMedia: "Profile image/video",
  blankMockup: "Blank mockup",
};

/** Ekleme (geri yukleme) sirasi: ebeveyn once. Silme bunun TERSI sirayla yapilir. */
export const TABLE_ORDER = [
  "ListingProfile",
  "Section",
  "Sku",
  "SkuDesign",
  "SkuFile",
  "GeneratedMockup",
  "ProfileMedia",
  "BlankMockup",
  "LibraryMockup",
  "ProfileMockupLink",
  "Listing",
  "ListingImage",
  "ListingVariation",
] as const;
export type TableName = (typeof TABLE_ORDER)[number];

/** Prisma delegesi adi (prisma[DELEGATE[tablo]]). */
export const DELEGATE: Record<TableName, string> = {
  ListingProfile: "listingProfile",
  Section: "section",
  Sku: "sku",
  SkuDesign: "skuDesign",
  SkuFile: "skuFile",
  GeneratedMockup: "generatedMockup",
  ProfileMedia: "profileMedia",
  BlankMockup: "blankMockup",
  LibraryMockup: "libraryMockup",
  ProfileMockupLink: "profileMockupLink",
  Listing: "listing",
  ListingImage: "listingImage",
  ListingVariation: "listingVariation",
};

export type Row = Record<string, unknown>;

/** Silinirken bagi koparilan (FK SetNull) ilanlarin eski baglantisi; geri yuklemede hedef varsa ve alan hala bossa yeniden baglanir. */
export type Patch = { table: "Listing"; field: "skuId" | "sectionId" | "profileId"; value: string; ids: string[] };

export type SnapshotMeta = {
  /** design: silinen tasarimin SKU'su ve eski numarasi */
  designSkuId?: string;
  designNumber?: number;
  /** blankMockup (kutuphane): silinen mockup'larin rengi (renk silinmis/yeniden adlandirilmis olabilir; geri yuklemede yeniden kurulur) */
  mockupColors?: { id: string; name: string; shade: string; rank: number }[];
  /** Geri yukleme sirasinda (cozumleyici) olusturulacak renkler */
  createColors?: { id: string; name: string; shade: string; rank: number }[];
};

export type Snapshot = {
  version: 1;
  rows: Partial<Record<TableName, Row[]>>;
  patches: Patch[];
  meta: SnapshotMeta;
};

export function emptySnapshot(): Snapshot {
  return { version: 1, rows: {}, patches: [], meta: {} };
}

export function rowsOf(s: Snapshot, table: TableName): Row[] {
  return s.rows[table] ?? [];
}

export function addRows(s: Snapshot, table: TableName, rows: Row[]): void {
  if (rows.length === 0) return;
  const cur = s.rows[table] ?? [];
  const seen = new Set(cur.map((r) => r.id));
  s.rows[table] = [...cur, ...rows.filter((r) => !seen.has(r.id))];
}

export function addPatch(s: Snapshot, field: Patch["field"], value: string, ids: string[]): void {
  if (ids.length === 0) return;
  const existing = s.patches.find((p) => p.field === field && p.value === value);
  if (existing) existing.ids = [...new Set([...existing.ids, ...ids])];
  else s.patches.push({ table: "Listing", field, value, ids: [...new Set(ids)] });
}

const DATE_FIELDS = new Set(["createdAt", "updatedAt", "etsyCreatedAt", "lastSyncedAt", "etsyMissingAt"]);

export function serializeSnapshot(s: Snapshot): string {
  return JSON.stringify(s);
}

/** JSON'u okur; tarih alanlari Date'e doner. Bozuk/uyumsuz veri icin hata firlatir. */
export function parseSnapshot(json: string): Snapshot {
  const raw = JSON.parse(json) as Snapshot;
  if (!raw || raw.version !== 1 || typeof raw.rows !== "object") throw new Error("Cannot read trash record.");
  const rows: Snapshot["rows"] = {};
  for (const table of TABLE_ORDER) {
    const list = raw.rows[table];
    if (!list) continue;
    rows[table] = list.map((r) => {
      const out: Row = { ...r };
      for (const key of Object.keys(out)) {
        if (DATE_FIELDS.has(key) && typeof out[key] === "string") out[key] = new Date(out[key] as string);
      }
      return out;
    });
  }
  return { version: 1, rows, patches: raw.patches ?? [], meta: raw.meta ?? {} };
}

export function parseJsonList<T>(json: string | null | undefined): T[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

export function expiresAtFrom(now: Date): Date {
  return new Date(now.getTime() + TRASH_RETENTION_DAYS * DAY_MS);
}

export function daysLeft(expiresAt: Date, now: Date): number {
  return Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS));
}

export type Counts = {
  sections: number;
  skus: number;
  designs: number;
  files: number;
  generatedMockups: number;
  /** Silinen uygulama ilanlari */
  listings: number;
  /** Uygulamadan kaldirilan (Etsy'ye dokunulmayan) ice aktarilmis ilanlar */
  importedRemoved: number;
  /** Silinmeyip yalnizca baglantisi kopan ilanlar (ice aktarilmis / Etsy'de taslak olmadigi icin korunan) */
  unlinkedListings: number;
  listingImages: number;
  profiles: number;
  media: number;
  blankMockups: number;
};

/** Snapshot'tan gorunen sayilar. */
export function countsOf(s: Snapshot): Counts {
  const listings = rowsOf(s, "Listing");
  const unlinked = new Set(s.patches.flatMap((p) => p.ids));
  return {
    sections: rowsOf(s, "Section").length,
    skus: rowsOf(s, "Sku").length,
    designs: rowsOf(s, "SkuDesign").length,
    files: rowsOf(s, "SkuFile").length,
    generatedMockups: rowsOf(s, "GeneratedMockup").length,
    listings: listings.filter((l) => l.origin !== "imported").length,
    importedRemoved: listings.filter((l) => l.origin === "imported").length,
    unlinkedListings: unlinked.size,
    listingImages: rowsOf(s, "ListingImage").length,
    profiles: rowsOf(s, "ListingProfile").length,
    media: rowsOf(s, "ProfileMedia").length,
    blankMockups: rowsOf(s, "BlankMockup").length + rowsOf(s, "LibraryMockup").length,
  };
}

export const COUNT_LABELS: [keyof Counts, string][] = [
  ["sections", "section(s)"],
  ["skus", "SKU"],
  ["designs", "design(s)"],
  ["files", "design file(s)"],
  ["generatedMockups", "generated mockup(s)"],
  ["listings", "app listing(s)"],
  ["importedRemoved", "imported listing(s) (only removed from the app)"],
  ["unlinkedListings", "listing(s) will be unlinked (the listing is not deleted)"],
  ["listingImages", "listing image(s)"],
  ["profiles", "profil"],
  ["media", "profile image(s)/video(s)"],
  ["blankMockups", "blank mockup"],
];
