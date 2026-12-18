// Senkron cercevesi: istemci ve sunucuda kullanilabilir tipler (server-only kod YOK).

/** Yeni faz yeni tur eklerken: buraya yaz + registry.ts'e kayit ekle (TS eksigi gosterir). */
export const SYNC_KINDS = ["sections-etsy", "etsy-refs", "drive-folders", "profile-blank-mockups", "profile-media", "designs", "generated-mockups"] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

export type SyncAction = "create" | "recreate" | "rename" | "link" | "mark-missing" | "delete" | "update" | "unchanged";

export const SYNC_ACTION_ORDER: SyncAction[] = ["create", "recreate", "rename", "link", "update", "delete", "mark-missing", "unchanged"];

export const SYNC_ACTION_LABELS: Record<SyncAction, string> = {
  create: "Will be created",
  recreate: "Will be recreated",
  rename: "Will be renamed",
  link: "Will be linked",
  update: "Will be updated",
  "mark-missing": "Missing (attention)",
  delete: "Will be deleted from the database",
  unchanged: "Unchanged",
};

export type SyncPlanItem = {
  /** Plan icinde kararli, tekil kimlik (uygulamada yeniden dogrulama anahtari). */
  id: string;
  action: SyncAction;
  label: string;
  detail?: string;
  /** true: yalnizca bilgi; uygulanmaz, secilemez. */
  informational?: boolean;
  /** Yalnizca sunucu tarafinda uygulama icin; istemciden gelen deger ASLA kullanilmaz (plan yeniden hesaplanir). */
  payload?: Record<string, string | null>;
};

export type SyncPlan = {
  kind: SyncKind;
  title: string;
  items: SyncPlanItem[];
  counts: Record<SyncAction, number>;
  warnings: string[];
};

export type SyncResult = {
  applied: number;
  failed: { label: string; error: string }[];
  warnings: string[];
};

export type SyncActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Bir plan ogesi varsayilan olarak secili mi? */
export function isSelectableItem(item: SyncPlanItem): boolean {
  return item.action !== "unchanged" && !item.informational;
}

export function emptyCounts(): Record<SyncAction, number> {
  return { create: 0, recreate: 0, rename: 0, link: 0, "mark-missing": 0, delete: 0, update: 0, unchanged: 0 };
}

export function buildPlan(kind: SyncKind, title: string, items: SyncPlanItem[], warnings: string[] = []): SyncPlan {
  const counts = emptyCounts();
  for (const it of items) counts[it.action]++;
  return { kind, title, items, counts, warnings };
}

/**
 * Uygulama oncesi yeniden dogrulama: istemcinin onayladigi kimliklerden yalnizca TAZE planda hala var olan
 * ve uygulanabilir olanlar secilir. Dis kimlikler `stale` olarak doner. Istemciden baska veri kullanilmaz.
 */
export function selectApplicable(fresh: SyncPlan, confirmedIds: readonly string[]): { items: SyncPlanItem[]; stale: string[] } {
  const wanted = new Set(confirmedIds);
  const items = fresh.items.filter((it) => wanted.has(it.id) && isSelectableItem(it));
  const ok = new Set(items.map((i) => i.id));
  const stale = [...wanted].filter((id) => !ok.has(id));
  return { items, stale };
}
