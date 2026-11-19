import {
  COLUMN_KEYS,
  emptyRow,
  type BulkRow,
  type CellErrors,
} from "@/lib/bulk/columns";
import type { ReadinessSummary } from "@/components/readiness/readiness-badge";
import type { ListingOrigin, LockGroup, SyncStatus } from "@/lib/listing-types";

/** new = henuz kaydedilmemis yeni satir, modified = kayitli satirda kaydedilmemis degisiklik */
export type RowStatus = "clean" | "new" | "modified";

export type GridRow = BulkRow & {
  /** Istemci tarafi benzersiz anahtar */
  _key: string;
  /** Veritabani kimligi (kaydedilmemisse null) */
  _id: string | null;
  _sync: SyncStatus | null;
  _syncError: string | null;
  /** Elle duzenlendigi icin profil degisikliklerinden korunan gruplar */
  _locks: LockGroup[];
  /** Ilanin bagli oldugu profil (yoksa null) */
  _profileId: string | null;
  /** imported = magazadan iceri aktarildi: salt okunur (kaydedilmez, toplu degisiklik/Etsy gonderimi disinda) */
  _origin: ListingOrigin;
  /** "Yayina hazirlik" ozeti (kayitli hal; kaydedilince yenilenir). Yeni/iceri aktarilan satirda yok */
  _ready?: ReadinessSummary;
  _status: RowStatus;
  /** Son kaydetme denemesinin hatasi */
  _saveError: string | null;
};

export type ErrorsByKey = Record<string, CellErrors>;

let counter = 0;
export function newKey(): string {
  counter += 1;
  return `r${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function newGridRow(values: Partial<BulkRow> = {}): GridRow {
  return {
    ...emptyRow(),
    ...values,
    _key: newKey(),
    _id: null,
    _sync: null,
    _syncError: null,
    _locks: [],
    _profileId: null,
    _origin: "app",
    _status: "new",
    _saveError: null,
  };
}

export function gridRowFromSaved(
  id: string,
  values: BulkRow,
  sync: SyncStatus,
  syncError: string | null,
  locks: LockGroup[] = [],
  profileId: string | null = null,
  origin: ListingOrigin = "app",
  ready?: ReadinessSummary,
): GridRow {
  return {
    ...values,
    _key: id,
    _id: id,
    _sync: sync,
    _syncError: syncError,
    _locks: locks,
    _profileId: profileId,
    _origin: origin,
    _ready: ready,
    _status: "clean",
    _saveError: null,
  };
}

export function valuesOf(row: GridRow): BulkRow {
  const out = emptyRow();
  for (const k of COLUMN_KEYS) out[k] = row[k];
  return out;
}

export function sameValues(a: GridRow, b: GridRow): boolean {
  return COLUMN_KEYS.every((k) => a[k] === b[k]);
}
