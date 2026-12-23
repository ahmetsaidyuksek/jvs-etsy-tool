// Shared retry helpers. No Drive URLs, credentials or image bytes are stored in the checkpoint.
export type RunItem = { designId: string; blankMockupId: string; size: number; selected: boolean };
type RunRow = {
  skuId: string; profileId: string; designId: string; blankMockupId: string;
  sizeBytes: number; selected: boolean; rank: number; status: string; driveFileId: string | null;
};

export function orderedRunItems(items: readonly RunItem[]): RunItem[] {
  return [...items.filter((i) => i.selected), ...items.filter((i) => !i.selected)];
}

/** Return only unfinished rows; reject a different selection or a damaged/stale run. */
export function unfinishedRunRows<T extends RunRow>(rows: readonly T[], skuId: string, profileId: string, items: readonly RunItem[]): T[] | null {
  const ordered = orderedRunItems(items);
  if (rows.length !== ordered.length) return null;
  const pending: T[] = [];
  const byKey = new Map(rows.map((r) => [JSON.stringify([r.designId, r.blankMockupId]), r]));
  for (const [index, item] of ordered.entries()) {
    const row = byKey.get(JSON.stringify([item.designId, item.blankMockupId]));
    if (!row || row.skuId !== skuId || row.profileId !== profileId || row.sizeBytes !== item.size ||
      row.selected !== item.selected || row.rank !== (item.selected ? index + 1 : 0)) return null;
    if (row.status === "uploaded" && row.driveFileId) continue;
    if ((row.status !== "pending" && row.status !== "failed") || row.driveFileId) return null;
    pending.push(row);
  }
  return pending;
}

export type RunCheckpoint = { runId: string; fingerprint: string; phase: "uploading" | "finalizing"; savedAt: number };
export const RUN_CHECKPOINT_TTL_MS = 24 * 60 * 60 * 1000;

export function readRunCheckpoint(raw: string | null, fingerprint: string, now = Date.now()): RunCheckpoint | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<RunCheckpoint> | null;
    if (!value || value.fingerprint !== fingerprint || typeof value.runId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(value.runId) || (value.phase !== "uploading" && value.phase !== "finalizing") ||
      typeof value.savedAt !== "number" || !Number.isFinite(value.savedAt) || value.savedAt > now || now - value.savedAt > RUN_CHECKPOINT_TTL_MS) return null;
    return value as RunCheckpoint;
  } catch { return null; }
}

async function digest(value: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", value)), (n) => n.toString(16).padStart(2, "0")).join("");
}

/** Hash each blob sequentially, so a refreshed tab only reuses a truly identical selection. */
export async function runFingerprint(items: readonly (RunItem & { blob: Blob })[], trashPrevious: boolean): Promise<string> {
  const hashes = [];
  for (const { blob, ...item } of items) hashes.push({ ...item, hash: await digest(await blob.arrayBuffer()) });
  return digest(new TextEncoder().encode(JSON.stringify({ items: hashes, trashPrevious })).buffer);
}
