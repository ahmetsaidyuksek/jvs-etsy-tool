// Ana klasor degisiminde tasinacak uygulama klasorlerinin planlanmasi (saf; Drive cagrisi yok).

export type MoveCandidate = {
  /** Gorunen ad (bolum adi veya "_Profiller") */
  label: string;
  folderId: string;
  /** Drive'dan okunan mevcut ust klasorler; bilinmiyorsa null (okunamadi) */
  parents: string[] | null;
};

export type MoveStep = { label: string; folderId: string };
export type SkipStep = { label: string; folderId: string; reason: "already" | "not-under-old-root" | "unknown" | "is-new-root" };

export type MovePlan = { move: MoveStep[]; skip: SkipStep[] };

/**
 * Eski kokun altindaki klasorleri yeni kokun altina tasima plani.
 * - Zaten yeni kokte olan atlanir; eski kokte olmayan (elle tasinmis) atlanir; yeni kokun kendisi atlanir.
 * - Ayni klasor birden cok kez gelirse tek kez islenir.
 */
export function buildMovePlan(args: { oldRootId: string; newRootId: string; candidates: MoveCandidate[] }): MovePlan {
  const { oldRootId, newRootId } = args;
  const seen = new Set<string>();
  const move: MoveStep[] = [];
  const skip: SkipStep[] = [];
  for (const c of args.candidates) {
    if (!c.folderId || seen.has(c.folderId)) continue;
    seen.add(c.folderId);
    const base = { label: c.label, folderId: c.folderId };
    if (c.folderId === newRootId) skip.push({ ...base, reason: "is-new-root" });
    else if (!c.parents) skip.push({ ...base, reason: "unknown" });
    else if (c.parents.includes(newRootId)) skip.push({ ...base, reason: "already" });
    else if (!c.parents.includes(oldRootId)) skip.push({ ...base, reason: "not-under-old-root" });
    else move.push(base);
  }
  return { move, skip };
}
