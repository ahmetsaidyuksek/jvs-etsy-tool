// "Ilanlar" sayfasinin URL sorgusu: liste ve tablo gorunumleri ayni parametreleri kullanir.
// Saf modul (sunucu/istemci ortak, "server-only" yok).
import {
  LISTING_ORIGINS,
  LISTING_STATES,
  SYNC_STATUSES,
  type ListingOrigin,
  type ListingState,
  type SyncStatus,
} from "@/lib/listing-types";

export const LISTINGS_PATH = "/listings";

export type ListingsView = "list" | "table";

/** unsynced = Etsy'ye gonderilmesi gerekenler (yerel + degisen + hatali) */
export const SYNC_FILTER_VALUES = [...SYNC_STATUSES, "unsynced"] as const;
export type SyncFilter = (typeof SYNC_FILTER_VALUES)[number];

export const READY_FILTER_VALUES = ["errors", "warnings"] as const;
export type ReadyFilter = (typeof READY_FILTER_VALUES)[number];

export type ListingsFilters = {
  q: string;
  state?: ListingState;
  sync?: SyncFilter;
  origin?: ListingOrigin;
  ads?: "on" | "off";
  missing?: boolean;
  ready?: ReadyFilter;
  /** Bolum kimligi */
  section?: string;
  /** Profil kimligi */
  profile?: string;
  /** Yalnizca bu ilan kimlikleri ("Yeni urun" sihirbazinin sonundaki baglanti) */
  ids?: string[];
};

export const MAX_FILTER_IDS = 200;

export type ListingsQuery = ListingsFilters & {
  view: ListingsView;
  page: number;
  /** import=1: tablo gorunumunde "Dosya Ice Aktar" penceresini ac (tek seferlik) */
  import: boolean;
};

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function pick<T extends string>(values: readonly T[], v: string | undefined): T | undefined {
  return values.find((x) => x === v);
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function parseIds(value: string | undefined): string[] {
  const out: string[] = [];
  for (const part of (value ?? "").split(",")) {
    const id = part.trim();
    if (ID_RE.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= MAX_FILTER_IDS) break;
  }
  return out;
}

export function parseListingsQuery(sp: SearchParamsRecord): ListingsQuery {
  const pageNum = Number(first(sp.page));
  let sync = pick(SYNC_FILTER_VALUES, first(sp.sync));
  // Eski /bulk?filter=unsynced|error baglantilari
  if (!sync) {
    const legacy = first(sp.filter);
    if (legacy === "unsynced" || legacy === "error") sync = legacy;
  }
  const ads = first(sp.ads);
  const section = first(sp.section);
  const profile = first(sp.profile);
  const ids = parseIds(first(sp.ids));
  return {
    q: (first(sp.q) ?? "").trim(),
    state: pick(LISTING_STATES, first(sp.state)),
    sync,
    origin: pick(LISTING_ORIGINS, first(sp.origin)),
    ads: ads === "on" || ads === "off" ? ads : undefined,
    missing: first(sp.missing) === "1" ? true : undefined,
    ready: pick(READY_FILTER_VALUES, first(sp.ready)),
    section: section && ID_RE.test(section) ? section : undefined,
    profile: profile && ID_RE.test(profile) ? profile : undefined,
    ids: ids.length > 0 ? ids : undefined,
    view: first(sp.view) === "table" ? "table" : "list",
    page: Number.isInteger(pageNum) && pageNum > 0 ? pageNum : 1,
    import: first(sp.import) === "1",
  };
}

/** Senkron filtresi -> veritabani durumlari */
export function syncStatusesFor(sync: SyncFilter | undefined): SyncStatus[] | undefined {
  if (!sync) return undefined;
  if (sync === "unsynced") return ["local", "dirty", "error"];
  return [sync];
}

export function hasActiveFilters(f: ListingsFilters): boolean {
  return Boolean(f.q || f.state || f.sync || f.origin || f.ads || f.missing || f.ready || f.section || f.profile || f.ids);
}

/** Gorunum/sayfa disindaki filtreler: secim kapsami ve tablo yeniden yukleme anahtari. */
export function filtersScope(f: ListingsFilters): string {
  return buildQueryString(f);
}

function buildQueryString(f: Partial<ListingsFilters>, extra?: { view?: ListingsView; page?: number }): string {
  const params = new URLSearchParams();
  if (f.q?.trim()) params.set("q", f.q.trim());
  if (f.state) params.set("state", f.state);
  if (f.sync) params.set("sync", f.sync);
  if (f.origin) params.set("origin", f.origin);
  if (f.section) params.set("section", f.section);
  if (f.profile) params.set("profile", f.profile);
  if (f.ready) params.set("ready", f.ready);
  if (f.ids && f.ids.length > 0) params.set("ids", f.ids.slice(0, MAX_FILTER_IDS).join(","));
  if (f.ads) params.set("ads", f.ads);
  if (f.missing) params.set("missing", "1");
  if (extra?.view === "table") params.set("view", "table");
  if (extra?.page && extra.page > 1) params.set("page", String(extra.page));
  return params.toString();
}

/** /listings?... baglantisi. Varsayilan degerler (liste gorunumu, sayfa 1, bos filtre) yazilmaz. */
export function buildListingsHref(f: Partial<ListingsFilters>, extra?: { view?: ListingsView; page?: number }): string {
  const qs = buildQueryString(f, extra);
  return qs ? `${LISTINGS_PATH}?${qs}` : LISTINGS_PATH;
}
