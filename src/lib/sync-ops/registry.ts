import "server-only";
import { SYNC_KINDS, type SyncKind, type SyncPlan, type SyncResult } from "./types";
import { applyAll, planAll, type AllPlan, type AllResult } from "./all";

export { SyncOpError, defineSyncKind, type SyncKindHandler } from "./define";
import type { SyncKindHandler } from "./define";

type Registry = Record<SyncKind, () => Promise<SyncKindHandler>>;

// Tembel yukleme: tur modulleri yalnizca gerektiginde yuklenir. Yeni tur: SYNC_KINDS'e ekle + buraya satir.
const REGISTRY: Registry = {
  "sections-etsy": async () => (await import("./kinds/sections-etsy")).sectionsEtsyKind,
  "etsy-refs": async () => (await import("./kinds/etsy-refs")).etsyRefsKind,
  "drive-folders": async () => (await import("./kinds/drive-folders")).driveFoldersKind,
  "profile-blank-mockups": async () => (await import("./kinds/profile-blank-mockups")).profileBlankMockupsKind,
  "profile-media": async () => (await import("./kinds/profile-media")).profileMediaKind,
  designs: async () => (await import("./kinds/designs")).designsKind,
  "generated-mockups": async () => (await import("./kinds/generated-mockups")).generatedMockupsKind,
};

export function isSyncKind(v: unknown): v is SyncKind {
  return typeof v === "string" && (SYNC_KINDS as readonly string[]).includes(v);
}

export async function getSyncKind(kind: SyncKind): Promise<SyncKindHandler> {
  return REGISTRY[kind]();
}

export async function planSync(kind: SyncKind, scope?: string): Promise<SyncPlan> {
  return (await getSyncKind(kind)).plan(scope);
}

export async function applySync(kind: SyncKind, scope: string | undefined, ids: readonly string[]): Promise<SyncResult> {
  return (await getSyncKind(kind)).apply(scope, ids);
}

export async function planAllSync(): Promise<AllPlan> {
  return planAll((k) => planSync(k));
}

export async function applyAllSync(selections: { kind: SyncKind; ids: string[] }[]): Promise<AllResult> {
  return applyAll((k, ids) => applySync(k, undefined, ids), selections);
}
