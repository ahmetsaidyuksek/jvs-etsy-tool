// Tekrar eden dosyalar (SHA-256 ozetine gore): ayni toplu yukleme icinde ve daha once yuklenenler.
import { FILE_ROLES, FILE_ROLE_LABELS, type FileRole } from "@/lib/sections/types";

export type HashedItem = { id: string; hash: string | null };

/** Aynı özete sahip ikinci ve sonraki dosyalar için, ilk görülen dosyanın kimliğini döndürür (id -> ilk dosya id). */
export function findBatchDuplicates(items: readonly HashedItem[]): Map<string, string> {
  const first = new Map<string, string>();
  const dups = new Map<string, string>();
  for (const it of items) {
    if (!it.hash) continue;
    const seen = first.get(it.hash);
    if (seen === undefined) first.set(it.hash, it.id);
    else dups.set(it.id, seen);
  }
  return dups;
}

export type KnownDuplicate = {
  hash: string;
  skuCode: string;
  designNumber: number;
  role: FileRole;
  sectionName: string;
};

const ROLE_TR: Record<FileRole, string> = Object.fromEntries(FILE_ROLES.map((r) => [r, FILE_ROLE_LABELS[r].toLocaleLowerCase("tr-TR")])) as Record<FileRole, string>;

export function describeKnownDuplicate(d: KnownDuplicate): string {
  return `${d.skuCode} – Tasarım ${d.designNumber} (${ROLE_TR[d.role]}) · ${d.sectionName}`;
}

export const HASH_RE = /^[0-9a-f]{64}$/;
