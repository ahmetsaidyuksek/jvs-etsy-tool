// "Hepsini senkron et": saf orkestrasyon (planlayici/uygulayici enjekte edilir; test edilebilir).
import type { SyncKind, SyncPlan, SyncResult } from "./types";

/** Guvenli sira: bolumler -> Drive klasorleri -> dosya turleri -> Etsy referanslari. Plan ve uygulama ayni sirayi kullanir. */
export const ALL_SYNC_ORDER: readonly SyncKind[] = [
  "sections-etsy",
  "drive-folders",
  "profile-blank-mockups",
  "profile-media",
  "designs",
  "generated-mockups",
  "etsy-refs",
];

export type KindPlanOutcome = { kind: SyncKind; plan: SyncPlan | null; error: string | null };
export type AllPlan = { outcomes: KindPlanOutcome[] };

export type KindApplyOutcome = { kind: SyncKind; result: SyncResult | null; error: string | null };
export type AllResult = { outcomes: KindApplyOutcome[]; applied: number; failed: number };

function msg(err: unknown): string {
  return err instanceof Error ? err.message.slice(0, 300) : "Bilinmeyen hata";
}

/** Turleri sirayla planlar; bir planlayicinin hatasi digerlerini engellemez. */
export async function planAll(plan: (kind: SyncKind) => Promise<SyncPlan>, kinds: readonly SyncKind[] = ALL_SYNC_ORDER): Promise<AllPlan> {
  const outcomes: KindPlanOutcome[] = [];
  for (const kind of kinds) {
    try {
      outcomes.push({ kind, plan: await plan(kind), error: null });
    } catch (err) {
      outcomes.push({ kind, plan: null, error: msg(err) });
    }
  }
  return { outcomes };
}

/** Secimleri ALL_SYNC_ORDER sirasiyla uygular (istemcinin sirasi onemsiz); bir turun hatasi digerlerini engellemez. */
export async function applyAll(
  apply: (kind: SyncKind, ids: string[]) => Promise<SyncResult>,
  selections: readonly { kind: SyncKind; ids: string[] }[],
): Promise<AllResult> {
  const outcomes: KindApplyOutcome[] = [];
  let applied = 0;
  let failed = 0;
  for (const kind of ALL_SYNC_ORDER) {
    const ids = selections.filter((s) => s.kind === kind).flatMap((s) => s.ids);
    if (ids.length === 0) continue;
    try {
      const result = await apply(kind, ids);
      applied += result.applied;
      failed += result.failed.length;
      outcomes.push({ kind, result, error: null });
    } catch (err) {
      failed += ids.length;
      outcomes.push({ kind, result: null, error: msg(err) });
    }
  }
  return { outcomes, applied, failed };
}
