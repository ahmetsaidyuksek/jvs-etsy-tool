// Bildirimler ve kurulum listesi: SAF mantik (istemci ve sunucu ortak; I/O yok).
// Metinler ceviri anahtarlariyla: notify.kinds.<kind>.title|body ve notify.setup.<key>.title|hint.

export const NOTIFICATION_KINDS = [
  "sale",
  "listingsNew",
  "listingsChanged",
  "listingsMissing",
  "pushFailed",
  "syncIssues",
  "backupFailed",
  "draftsSent",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export const isNotificationKind = (v: unknown): v is NotificationKind => typeof v === "string" && (NOTIFICATION_KINDS as readonly string[]).includes(v);

/** Ton: arayuzde nokta rengi */
export const KIND_TONE: Record<NotificationKind, "good" | "info" | "warn" | "error"> = {
  sale: "good",
  listingsNew: "info",
  listingsChanged: "info",
  listingsMissing: "warn",
  pushFailed: "error",
  syncIssues: "warn",
  backupFailed: "error",
  draftsSent: "good",
};

export type NotificationDTO = {
  id: string;
  kind: NotificationKind;
  vars: Record<string, string | number>;
  href: string | null;
  read: boolean;
  createdAt: string;
};

/** Kayitli JSON -> yer tutucular (yalnizca metin/sayi; bozuksa bos). */
export function parseVars(raw: string | null | undefined): Record<string, string | number> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Record<string, string | number> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === "string") out[k] = x.slice(0, 200);
      else if (typeof x === "number" && Number.isFinite(x)) out[k] = x;
    }
    return out;
  } catch {
    return {};
  }
}

/** Para: sent/kurus degil, Etsy grandtotal {amount, divisor, currency_code} -> "$24.99" (bilinmeyen para biriminde "24.99 EUR"). */
export function formatMoney(m: { amount: number; divisor: number; currency_code: string } | null | undefined): string {
  if (!m || !Number.isFinite(m.amount) || !m.divisor) return "";
  const v = (m.amount / m.divisor).toFixed(2);
  return m.currency_code === "USD" ? `$${v}` : `${v} ${m.currency_code}`;
}

// --- Kurulum listesi -----------------------------------------------------------------------------------

export const SETUP_KEYS = [
  "etsyConnected",
  "driveConnected",
  "driveRoot",
  "pickerConfigured",
  "cronSecret",
  "shipping",
  "returnPolicy",
  "readiness",
  "taxonomy",
  "section",
  "profile",
  "mockupTemplate",
  "catalogColors",
] as const;
export type SetupKey = (typeof SETUP_KEYS)[number];

export type SetupInput = {
  etsyConnected: boolean;
  driveConnected: boolean;
  driveRoot: boolean;
  pickerConfigured: boolean;
  cronSecret: boolean;
  defaults: { shipping: boolean; returnPolicy: boolean; readiness: boolean; taxonomy: boolean };
  sections: number;
  activeProfiles: number;
  mockupTemplates: number;
  catalogColorModels: number;
};

export type SetupItem = { key: SetupKey; done: boolean; href: string; /** zorunlu degil: eksikse uyari sayilmaz ama listede gorunur */ optional?: boolean };

const SETTINGS = "/settings";

/** Kurulum adimlari (sira onemli: once baglantilar, sonra varsayilanlar, sonra icerik). */
export function buildSetup(i: SetupInput): SetupItem[] {
  return [
    { key: "etsyConnected", done: i.etsyConnected, href: `${SETTINGS}#baglanti` },
    { key: "driveConnected", done: i.driveConnected, href: `${SETTINGS}#drive` },
    { key: "driveRoot", done: i.driveConnected && i.driveRoot, href: `${SETTINGS}#drive` },
    { key: "pickerConfigured", done: i.pickerConfigured, href: `${SETTINGS}#drive`, optional: true },
    { key: "cronSecret", done: i.cronSecret, href: "/settings#senkron" },
    { key: "shipping", done: i.defaults.shipping, href: `${SETTINGS}#varsayilanlar` },
    { key: "returnPolicy", done: i.defaults.returnPolicy, href: `${SETTINGS}#varsayilanlar` },
    { key: "readiness", done: i.defaults.readiness, href: `${SETTINGS}#varsayilanlar` },
    { key: "taxonomy", done: i.defaults.taxonomy, href: `${SETTINGS}#varsayilanlar` },
    { key: "section", done: i.sections > 0, href: "/bolumler" },
    { key: "profile", done: i.activeProfiles > 0, href: "/profiles" },
    { key: "mockupTemplate", done: i.mockupTemplates > 0, href: "/bos-mockuplar" },
    { key: "catalogColors", done: i.catalogColorModels > 0, href: "/katalog", optional: true },
  ];
}

/** Rozet: okunmamis bildirim + eksik (zorunlu) kurulum adimi. */
export const missingSetupCount = (items: readonly SetupItem[]): number => items.filter((s) => !s.done && !s.optional).length;
