// Etsy ledger kaydi ayristirma ve senkron pencereleri: SAF modul.
import type { EtsyLedgerEntryRaw } from "@/lib/etsy/types";

export type ParsedLedgerEntry = {
  entryId: string;
  createdAt: Date;
  amountCents: number;
  currency: string;
  description: string;
  ledgerType: string;
  referenceType: string;
  referenceId: string | null;
  balanceCents: number | null;
  raw: string;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function parseLedgerEntry(e: EtsyLedgerEntryRaw): ParsedLedgerEntry | null {
  if (e.entry_id == null || e.entry_id === "") return null;
  const amount = num(e.amount);
  const ts = num(e.created_timestamp) ?? num(e.create_date);
  if (amount === null || ts === null || ts <= 0) return null;
  const refId = e.reference_id == null || e.reference_id === "" ? null : String(e.reference_id).slice(0, 64);
  return {
    entryId: String(e.entry_id),
    createdAt: new Date(ts * 1000),
    amountCents: amount,
    currency: str(e.currency, 8).toUpperCase() || "USD",
    description: str(e.description, 300),
    ledgerType: str(e.ledger_type, 80),
    referenceType: str(e.reference_type, 80),
    referenceId: refId,
    balanceCents: num(e.balance),
    raw: JSON.stringify({ ledger: e.ledger_id ?? null, seq: e.sequence_number ?? null, parent: e.parent_entry_id ?? null }),
  };
}

const DAY_S = 86_400;
export const WINDOW_DAYS = 30;
export const FIRST_SYNC_DAYS = 365;
export const OVERLAP_DAYS = 1;

export type LedgerWindow = { minCreated: number; maxCreated: number };

/** [fromS, toS] araligini en fazla 30 gunluk, eskiden yeniye pencerelere boler (pencereler birbirine degmez, bosluk kalmaz). */
export function chunkWindows(fromS: number, toS: number, days = WINDOW_DAYS): LedgerWindow[] {
  const out: LedgerWindow[] = [];
  const step = days * DAY_S;
  for (let start = fromS; start <= toS; start += step) {
    out.push({ minCreated: start, maxCreated: Math.min(start + step - 1, toS) });
  }
  return out;
}

/** Ilk senkron: son 365 gun. Sonrakiler: en son kayit - 1 gun (365 gunden geriye gitmez). */
export function ledgerSyncStart(lastEntryAt: Date | null, nowMs: number): number {
  const floor = Math.floor(nowMs / 1000) - FIRST_SYNC_DAYS * DAY_S;
  if (!lastEntryAt) return floor;
  return Math.max(floor, Math.floor(lastEntryAt.getTime() / 1000) - OVERLAP_DAYS * DAY_S);
}
