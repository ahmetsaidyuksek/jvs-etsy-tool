// Etkinlik gunlugu: saf (DB'siz) mantik. Kategoriler, gizli bilgi temizleme, filtre, gun gruplama, bellek suresi.
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";

export const ACTIVITY_LEVELS = ["info", "warn", "error"] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];

export const RETENTION_DAYS = 90;
export const PAGE_SIZE = 50;

export type ActivityCategoryId = "delete" | "etsy" | "sync" | "bulk" | "upload" | "settings" | "copy" | "edit" | "backup";

export type ActivityCategory = { id: ActivityCategoryId; label: string; prefixes: string[] };

/** `action` degerleri "<onek>.<islem>" biciminde; kategori onekten bulunur. */
export const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  { id: "delete", label: "Silme", prefixes: ["trash"] },
  { id: "etsy", label: "Etsy", prefixes: ["etsy"] },
  { id: "sync", label: "Senkron", prefixes: ["sync"] },
  { id: "bulk", label: "Toplu", prefixes: ["bulk"] },
  { id: "upload", label: "Yükleme", prefixes: ["upload"] },
  { id: "copy", label: "Kopyalama", prefixes: ["copy"] },
  { id: "edit", label: "Düzenleme", prefixes: ["edit"] },
  { id: "settings", label: "Ayarlar", prefixes: ["settings"] },
  { id: "backup", label: "Yedek", prefixes: ["backup"] },
];

export function categoryOf(action: string): ActivityCategory | null {
  const prefix = action.split(".")[0] ?? "";
  return ACTIVITY_CATEGORIES.find((c) => c.prefixes.includes(prefix)) ?? null;
}

export function categoryById(id: string | null | undefined): ActivityCategory | null {
  return ACTIVITY_CATEGORIES.find((c) => c.id === id) ?? null;
}

export function normalizeLevel(level: string | null | undefined): ActivityLevel {
  return (ACTIVITY_LEVELS as readonly string[]).includes(level ?? "") ? (level as ActivityLevel) : "info";
}

// --- Detay temizleme -------------------------------------------------------------------------

export type DetailValue = string | number | boolean | null;
export type Details = Record<string, DetailValue>;

const SENSITIVE_KEY = /token|secret|password|passwd|authorization|api[_-]?key|cookie|bearer|credential|refresh|verifier/i;
const MAX_KEYS = 20;
const MAX_VALUE_LENGTH = 300;
const MAX_JSON_LENGTH = 4000;

function clip(s: string): string {
  return s.length > MAX_VALUE_LENGTH ? `${s.slice(0, MAX_VALUE_LENGTH)}…` : s;
}

/** Gizli anahtarlari atar, degerleri duzlestirir/kirpar. Her girdiyle calisir, asla atmaz. */
export function sanitizeDetails(input: unknown): Details {
  const out: Details = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  let count = 0;
  for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
    if (count >= MAX_KEYS) break;
    if (SENSITIVE_KEY.test(key)) continue;
    let value: DetailValue;
    if (raw === null || raw === undefined) value = null;
    else if (typeof raw === "number") value = Number.isFinite(raw) ? raw : null;
    else if (typeof raw === "boolean") value = raw;
    else if (typeof raw === "string") value = clip(raw);
    else if (Array.isArray(raw)) {
      value = clip(
        raw
          .map((x) => (typeof x === "string" || typeof x === "number" ? String(x) : ""))
          .filter(Boolean)
          .join(", "),
      );
    } else continue;
    out[key.slice(0, 40)] = value;
    count++;
  }
  return out;
}

export function serializeDetails(input: unknown): string {
  const json = JSON.stringify(sanitizeDetails(input));
  return json.length > MAX_JSON_LENGTH ? "{}" : json;
}

export function parseDetails(json: string | null | undefined): Details {
  if (!json) return {};
  try {
    return sanitizeDetails(JSON.parse(json));
  } catch {
    return {};
  }
}

export type DetailRow = { key: string; label: string; value: string };

const DETAIL_LABELS: Record<string, string> = {
  count: "Adet",
  succeeded: "Başarılı",
  failed: "Başarısız",
  skipped: "Atlanan",
  created: "Oluşturulan",
  updated: "Güncellenen",
  applied: "Uygulanan",
  unchanged: "Değişmeyen",
  missing: "Etsy'de bulunamayan",
  skus: "SKU",
  files: "Dosya",
  listings: "İlan",
  designs: "Tasarım",
  images: "Görsel",
  kind: "Tür",
  error: "Hata",
  code: "Kod",
  etsyListingId: "Etsy ilan no",
  moved: "Taşınan",
  withMedia: "Medya ile",
  etsyDrafts: "Etsy taslağı silindi",
  sectionId: "Bölüm kimliği",
};

export function formatDetails(details: Details, t: TFunction = DEFAULT_T): DetailRow[] {
  return Object.entries(details)
    .filter(([, v]) => v !== null && v !== "")
    .map(([key, v]) => ({
      key,
      label: key in DETAIL_LABELS ? t(`log.detail.${key as "count"}`) : key,
      value: typeof v === "boolean" ? (v ? t("log.yes") : t("log.no")) : String(v),
    }));
}

// --- Filtre ------------------------------------------------------------------------------------

/** Sayfa adres parametrelerini guvenli bicime getirir. */
export function normalizeFilter(raw: { category?: string | string[]; q?: string | string[]; page?: string | string[] }): {
  category: ActivityCategoryId | null;
  q: string;
  page: number;
} {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const category = categoryById(one(raw.category))?.id ?? null;
  const q = one(raw.q).trim().slice(0, 100);
  const p = Number.parseInt(one(raw.page), 10);
  return { category, q, page: Number.isFinite(p) && p >= 1 && p <= 10000 ? p : 1 };
}

/** Prisma where: kategori onekleri VE metin (etiket/islem/detay icinde). */
export function buildWhere(filter: { category?: string | null; q?: string | null }): { AND: object[] } {
  const and: object[] = [];
  const cat = categoryById(filter.category);
  if (cat) and.push({ OR: cat.prefixes.map((p) => ({ action: { startsWith: `${p}.` } })) });
  const q = (filter.q ?? "").trim();
  if (q) and.push({ OR: [{ label: { contains: q } }, { action: { contains: q } }, { details: { contains: q } }] });
  return { AND: and };
}

// --- Bellek suresi -----------------------------------------------------------------------------

export function retentionCutoff(now: Date, days = RETENTION_DAYS): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

// --- Zaman/gruplama ----------------------------------------------------------------------------

export const LOG_TIME_ZONE = "Europe/Istanbul";

/** Europe/Istanbul takvim gunu, "YYYY-MM-DD". */
export function dayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: LOG_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function formatTime(date: Date, intl = "tr-TR"): string {
  return new Intl.DateTimeFormat(intl, { timeZone: LOG_TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(date);
}

export function dayLabel(key: string, now: Date, t: TFunction = DEFAULT_T, intl = "tr-TR"): string {
  if (key === dayKey(now)) return t("log.today");
  if (key === dayKey(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return t("log.yesterday");
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat(intl, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", weekday: "long" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function groupByDay<T extends { createdAt: Date }>(rows: readonly T[]): { day: string; rows: T[] }[] {
  const groups: { day: string; rows: T[] }[] = [];
  for (const row of rows) {
    const day = dayKey(row.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(row);
    else groups.push({ day, rows: [row] });
  }
  return groups;
}

// --- Varlik baglantisi -------------------------------------------------------------------------

export const LINKABLE_ENTITY_TYPES = ["section", "sku", "listing", "profile"] as const;

/** Varligin sayfasi. SKU sayfasi bolum kimligi ister (details.sectionId). */
export function entityHref(entityType: string, entityId: string | null, details?: Details): string | null {
  if (!entityId) return null;
  switch (entityType) {
    case "section":
      return `/bolumler/${entityId}`;
    case "sku": {
      const sectionId = details?.sectionId;
      return typeof sectionId === "string" && sectionId ? `/bolumler/${sectionId}/sku/${entityId}` : null;
    }
    case "listing":
      return `/listings/${entityId}`;
    case "profile":
      return `/profiles/${entityId}`;
    default:
      return null;
  }
}
