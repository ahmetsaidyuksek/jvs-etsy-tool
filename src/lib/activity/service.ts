import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { viewLabels } from "@/lib/view-labels";
import { prisma } from "@/lib/db";
import {
  LINKABLE_ENTITY_TYPES,
  PAGE_SIZE,
  buildWhere,
  entityHref,
  normalizeLevel,
  parseDetails,
  retentionCutoff,
  type ActivityLevel,
  type Details,
} from "./model";

export type ActivityRowDTO = {
  id: string;
  scopeLabel: string;
  createdAt: Date;
  action: string;
  entityType: string;
  label: string;
  details: Details;
  level: ActivityLevel;
  /** Varlik hala varsa sayfasi */
  href: string | null;
};

export type ActivityPage = { rows: ActivityRowDTO[]; total: number; page: number; pageCount: number };

type Delegate = "section" | "sku" | "listing" | "listingProfile";
const DELEGATE_OF: Record<(typeof LINKABLE_ENTITY_TYPES)[number], Delegate> = {
  section: "section",
  sku: "sku",
  listing: "listing",
  profile: "listingProfile",
};

async function existingIds(type: (typeof LINKABLE_ENTITY_TYPES)[number], ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const d = DELEGATE_OF[type];
  const where = { id: { in: ids } };
  const rows = await (prisma[d] as unknown as { findMany(a: { where: typeof where; select: { id: true } }): Promise<{ id: string }[]> }).findMany({
    where,
    select: { id: true },
  });
  return new Set(rows.map((r) => r.id));
}

export async function listActivity(filter: { category: string | null; q: string; page: number }): Promise<ActivityPage> {
  const where = buildWhere(filter);
  const labels = await viewLabels();
  const total = await prisma.activityLog.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filter.page, pageCount);
  const raw = await prisma.activityLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });

  const wanted = new Map<(typeof LINKABLE_ENTITY_TYPES)[number], Set<string>>();
  for (const r of raw) {
    const t = r.entityType as (typeof LINKABLE_ENTITY_TYPES)[number];
    if (r.entityId && (LINKABLE_ENTITY_TYPES as readonly string[]).includes(t) && !r.action.startsWith("trash.")) {
      if (!wanted.has(t)) wanted.set(t, new Set());
      wanted.get(t)!.add(r.entityId);
    }
  }
  const alive = new Map<string, Set<string>>();
  await Promise.all([...wanted].map(async ([t, ids]) => alive.set(t, await existingIds(t, [...ids]))));

  const rows = raw.map((r): ActivityRowDTO => {
    const details = parseDetails(r.details);
    const exists = r.entityId ? (alive.get(r.entityType)?.has(r.entityId) ?? false) : false;
    return {
      id: r.id,
      scopeLabel: labels.label(r.shopRecordId),
      createdAt: r.createdAt,
      action: r.action,
      entityType: r.entityType,
      label: r.label,
      details,
      level: normalizeLevel(r.level),
      href: exists && !labels.allShops ? entityHref(r.entityType, r.entityId, details) : null,
    };
  });
  return { rows, total, page, pageCount };
}

/** 90 gunden eski gunluk satirlarini siler (gunluk cron). */
export async function purgeOldActivity(now: Date = new Date()): Promise<number> {
  const { shopRecordId } = await getBusinessScope();
  const res = await prisma.activityLog.deleteMany({ where: { AND: [{ shopRecordId: shopRecordId ?? "" }], createdAt: { lt: retentionCutoff(now) } } });
  return res.count;
}
