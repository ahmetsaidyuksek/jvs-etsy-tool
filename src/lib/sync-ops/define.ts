import "server-only";
import { selectApplicable, type SyncPlan, type SyncPlanItem, type SyncResult } from "./types";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class SyncOpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncOpError";
  }
}

export type SyncKindHandler = {
  /** Etsy/Drive'dan YALNIZCA okuyarak plan uretir; hicbir sey yazmaz. */
  plan(scope?: string): Promise<SyncPlan>;
  /** Plani yeniden hesaplar, yalnizca onaylanan ve hala gecerli ogeleri uygular. */
  apply(scope: string | undefined, ids: readonly string[]): Promise<SyncResult>;
};

/** Tur yazarken: `plan` + `applyItems` (zaten yeniden dogrulanmis ogeleri alir) verilir. */
export function defineSyncKind(def: {
  plan(scope?: string): Promise<SyncPlan>;
  applyItems(scope: string | undefined, items: SyncPlanItem[]): Promise<SyncResult>;
}): SyncKindHandler {
  return {
    plan: def.plan,
    async apply(scope, ids) {
      const fresh = await def.plan(scope);
      const { items, stale } = selectApplicable(fresh, ids);
      const res: SyncResult =
        items.length > 0 ? await def.applyItems(scope, items) : { applied: 0, failed: [], warnings: [] };
      if (stale.length > 0) {
        res.warnings.push(`${stale.length} öğe artık geçerli olmadığı için atlandı (durum değişmiş olabilir).`);
      }
      return res;
    },
  };
}

