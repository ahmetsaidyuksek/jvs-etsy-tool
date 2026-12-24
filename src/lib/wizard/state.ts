// "Liste uret" sihirbazinin URL durumu: /new-product?step=mockup&section=<id>&skus=a,b&listings=x,y
// 1. adim "pick": Drive'daki tasarimlarin bolumleri listelenir; "upload" (sifirdan tasarim at) 1. adimin alternatifidir.
// Saf fonksiyonlar (istemci/sunucu ortak). Durum URL'de tutulur; yenileme ve devam etme boylece calisir.

export const WIZARD_PATH = "/new-product";
/** Adim cubugundaki adimlar */
export const WIZARD_STEPS = ["pick", "mockup", "text", "review"] as const;
/** "upload" = 1. adimin "sifirdan tasarim at" hali (adim cubugunda 1. adim olarak gorunur) */
export type WizardStep = (typeof WIZARD_STEPS)[number] | "upload";
const ALL_STEPS: readonly string[] = [...WIZARD_STEPS, "upload"];

export const MAX_WIZARD_SKUS = 100;
export const MAX_WIZARD_LISTINGS = 200;

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export type WizardState = {
  step: WizardStep;
  /** Bolum kimligi (yukleme/mockup adimlari) */
  section?: string;
  /** Yuklenen / secilen SKU kimlikleri */
  skus: string[];
  /** Mockup adiminda olusturulan taslak ilan kimlikleri */
  listings: string[];
  /** Inceleme adimina gelince taslaklar Etsy'ye otomatik gonderilsin */
  auto?: boolean;
};

type Param = string | string[] | undefined;

function first(v: Param): string | undefined {
  return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
}

/** Virgullu kimlik listesi -> temiz, tekrarsiz liste (gecersiz parcalar atilir, `max` ile sinirlanir). */
export function parseIdList(value: Param, max: number): string[] {
  const raw = Array.isArray(value) ? value.join(",") : (value ?? "");
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const id = part.trim();
    if (ID_RE.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

export function parseWizardStep(value: Param): WizardStep {
  const v = first(value);
  return ALL_STEPS.includes(v ?? "") ? (v as WizardStep) : "pick";
}

export function parseWizardState(sp: Record<string, Param>): WizardState {
  const section = first(sp.section);
  return {
    step: parseWizardStep(sp.step),
    section: section && ID_RE.test(section) ? section : undefined,
    skus: parseIdList(sp.skus, MAX_WIZARD_SKUS),
    listings: parseIdList(sp.listings, MAX_WIZARD_LISTINGS),
    auto: first(sp.auto) === "1",
  };
}

/** /new-product?... baglantisi. Varsayilan adim (pick) ve bos alanlar yazilmaz. */
export function buildWizardHref(s: Partial<WizardState> & { step?: WizardStep }): string {
  const q = new URLSearchParams();
  if (s.step && s.step !== "pick") q.set("step", s.step);
  if (s.section) q.set("section", s.section);
  if (s.skus && s.skus.length > 0) q.set("skus", s.skus.slice(0, MAX_WIZARD_SKUS).join(","));
  if (s.listings && s.listings.length > 0) q.set("listings", s.listings.slice(0, MAX_WIZARD_LISTINGS).join(","));
  if (s.auto) q.set("auto", "1");
  const qs = q.toString();
  return qs ? `${WIZARD_PATH}?${qs}` : WIZARD_PATH;
}

/**
 * Adima gecilebilir mi? Yukleme her zaman; mockup bolum ya da SKU ister; metin ve inceleme ilan (ya da SKU) ister.
 * Metin/inceleme SKU'larla da acilabilir: ilanlar o SKU'lardan bulunur.
 */
export function isStepReachable(s: WizardState, step: WizardStep): boolean {
  switch (step) {
    case "pick":
    case "upload":
      return true;
    case "mockup":
      return Boolean(s.section) || s.skus.length > 0;
    case "text":
    case "review":
      return s.listings.length > 0 || s.skus.length > 0;
  }
}

/** Baska adima gecerken durum korunur. */
export function stepHref(s: WizardState, step: WizardStep): string {
  return buildWizardHref({ ...s, step, auto: false });
}

/** Adim cubugundaki sira ("upload" 1. adim sayilir). */
export function stepIndex(step: WizardStep): number {
  return step === "upload" ? 0 : WIZARD_STEPS.indexOf(step);
}
