// Mockup uretim PLANI: saf fonksiyonlar (istemci ve sunucuda ortak; "server-only" yok).
// Hangi tasarim hangi bos mockup'a, hangi kutuya hangi dosyayla basilacak; varsayilan secim, 20 gorsel butcesi,
// dosya adlari ve cikti boyutu burada hesaplanir. Canvas cizimi render.ts'dedir.
import { MAX_LISTING_IMAGES, sanitizeName } from "../profile-media/types";
import { MOCKUP_OUTPUT_MAX_SIDE } from "../etsy/limits";
import type { PrintArea, PrintRole } from "./geometry";

export type Shade = "light" | "dark";
export type InkTone = "any" | "light" | "dark";

/** Cikti JPEG kalitesi ve uzun kenar ust siniri (piksel). */
export const JPEG_QUALITY = 0.92;
export const OUTPUT_MAX_SIDE = MOCKUP_OUTPUT_MAX_SIDE;
/** Bir SKU x profil icin uretilebilecek en fazla gorsel (tasarim x uyumlu mockup). */
export const MAX_RENDERS_PER_PAIR = 120;

export type PlanColor = { value: string; shade: Shade };
export type PlanDesignFile = { role: PrintRole; driveFileId: string };
export type PlanDesign = { id: string; number: number; inkTone: InkTone; files: PlanDesignFile[]; /** Cok kisili mockup icin kisi (dad, mom, p1...); bos = herkes */ person?: string };
export type PlanMockup = {
  id: string;
  driveFileId: string;
  colorValue: string;
  viewLabel: string;
  rank: number;
  width: number | null;
  height: number | null;
  printAreas: PrintArea[];
  /** Tisort turu (bos = her yerde) ve secimler: mockup sayfasi filtreleri ve tur eslesmesi icin */
  garmentType: string;
  genders: string[];
  placements: string[];
  views: string[];
  /** Profilde "Ana gorsel": ilanda ilk siraya konur */
  isPrimary: boolean;
};

// --- Uyumluluk -------------------------------------------------------------------------

/** Acik murekkep -> yalnizca KOYU kiyafet; koyu murekkep -> yalnizca ACIK kiyafet; any -> hepsi. */
export function isToneCompatible(tone: InkTone | string, shade: Shade): boolean {
  if (tone === "light") return shade === "dark";
  if (tone === "dark") return shade === "light";
  return true;
}

export function mockupShade(colors: readonly PlanColor[], colorValue: string): Shade | null {
  return colors.find((c) => c.value === colorValue)?.shade ?? null;
}

/** Mockup siralamasi: profil renk sirasi, sonra renk icindeki sira, sonra gorunum adi. Profilde olmayan renk sona. */
export function sortMockups<T extends Pick<PlanMockup, "id" | "colorValue" | "rank" | "viewLabel">>(
  mockups: readonly T[],
  colors: readonly PlanColor[],
): T[] {
  const idx = (c: string) => {
    const i = colors.findIndex((x) => x.value === c);
    return i < 0 ? colors.length : i;
  };
  return [...mockups].sort(
    (a, b) =>
      idx(a.colorValue) - idx(b.colorValue) ||
      a.rank - b.rank ||
      a.viewLabel.localeCompare(b.viewLabel, "tr") ||
      a.id.localeCompare(b.id),
  );
}

export function compatibleMockups<T extends PlanMockup>(design: Pick<PlanDesign, "inkTone">, mockups: readonly T[], colors: readonly PlanColor[]): T[] {
  return sortMockups(mockups, colors).filter((m) => {
    if (design.inkTone === "any") return true;
    const shade = mockupShade(colors, m.colorValue);
    return shade !== null && isToneCompatible(design.inkTone, shade);
  });
}

/** Profilin mockup'lari secilen tonlari karsiliyor mu? Karsilamayan tonlari dondurur (bos = sorun yok). */
export function missingMockupTones(tones: readonly (InkTone | string)[], counts: { light: number; dark: number }): InkTone[] {
  const missing = new Set<InkTone>();
  for (const t of tones) {
    if (t === "light" && counts.dark === 0) missing.add("light");
    else if (t === "dark" && counts.light === 0) missing.add("dark");
    else if (t !== "light" && t !== "dark" && counts.light + counts.dark === 0) missing.add("any");
  }
  return [...missing];
}

// --- Cizim plani -----------------------------------------------------------------------

export type RenderItem = { areaId: string; role: PrintRole; driveFileId: string; area: PrintArea };

export type RenderJob = {
  /** `<tasarimId>:<mockupId>` */
  key: string;
  designId: string;
  designNumber: number;
  mockupId: string;
  colorValue: string;
  viewLabel: string;
  items: RenderItem[];
};

export type SkippedDesign = { designId: string; designNumber: number; reason: "no-compatible-mockup" | "no-matching-files" };

export const renderKey = (designId: string, mockupId: string): string => `${designId}:${mockupId}`;

/**
 * Her tasarim x uyumlu bos mockup icin bir cizim isi. Kutu rolu ile tasarimin ayni rolundaki dosya eslesir;
 * dosyasi olmayan kutu atlanir, hicbir kutu dosya almazsa mockup o tasarim icin atlanir.
 * Sira: tasarim numarasi, sonra mockup sirasi.
 */
export function planRenders(
  designs: readonly PlanDesign[],
  mockups: readonly PlanMockup[],
  colors: readonly PlanColor[],
): { jobs: RenderJob[]; skipped: SkippedDesign[] } {
  const jobs: RenderJob[] = [];
  const skipped: SkippedDesign[] = [];
  const sorted = [...designs].sort((a, b) => a.number - b.number);
  // Cok kisili mockup (kutularinda kisi var) + kisiye atanmis tasarimlar: mockup BIR KEZ cizilir, her kutu kendi kisisinin
  // tasarimini alir (kisisi olmayan kutu / tasarimi olmayan kisi -> kisisiz tasarim). Kisiye atanmis tasarim yoksa
  // cok kisili mockup da normal mockup gibi her tasarimla (tum kutular ayni tasarim: "matching") cizilir.
  const labelled = sorted.filter((d) => d.person);
  const isGroup = (m: PlanMockup) => m.printAreas.some((a) => a.person);
  const groupMockups = labelled.length ? mockups.filter(isGroup) : [];
  const groupIds = new Set(groupMockups.map((m) => m.id));
  if (groupMockups.length) {
    const byPerson = new Map(labelled.map((d) => [d.person!, d]));
    const general = sorted.find((d) => !d.person) ?? null;
    for (const m of sortMockups(groupMockups, colors)) {
      const shade = mockupShade(colors, m.colorValue);
      const items: RenderItem[] = [];
      const used: PlanDesign[] = [];
      for (const area of m.printAreas) {
        const d = (area.person && byPerson.get(area.person)) || general;
        if (!d || (shade && !isToneCompatible(d.inkTone, shade))) continue;
        const file = d.files.find((f) => f.role === area.role);
        if (!file) continue;
        items.push({ areaId: area.id, role: area.role, driveFileId: file.driveFileId, area });
        if (!used.includes(d)) used.push(d);
      }
      if (items.length === 0) continue;
      const first = used.sort((a, b) => a.number - b.number)[0];
      jobs.push({ key: renderKey(first.id, m.id), designId: first.id, designNumber: first.number, mockupId: m.id, colorValue: m.colorValue, viewLabel: m.viewLabel, items });
    }
  }
  for (const design of sorted) {
    const compatible = compatibleMockups(design, mockups.filter((m) => !groupIds.has(m.id)), colors);
    let count = 0;
    for (const m of compatible) {
      const items: RenderItem[] = [];
      for (const area of m.printAreas) {
        const file = design.files.find((f) => f.role === area.role);
        if (file) items.push({ areaId: area.id, role: area.role, driveFileId: file.driveFileId, area });
      }
      if (items.length === 0) continue;
      jobs.push({
        key: renderKey(design.id, m.id),
        designId: design.id,
        designNumber: design.number,
        mockupId: m.id,
        colorValue: m.colorValue,
        viewLabel: m.viewLabel,
        items,
      });
      count++;
    }
    if (count === 0) {
      skipped.push({ designId: design.id, designNumber: design.number, reason: compatible.length === 0 ? "no-compatible-mockup" : "no-matching-files" });
    }
  }
  return { jobs, skipped };
}

// --- Cikti boyutu ----------------------------------------------------------------------

/** Bos mockup'in kendi boyutu; uzun kenar `cap` pikseli gecerse oran korunarak kucultulur (buyutme yok). */
export function outputSize(width: number, height: number, cap: number = OUTPUT_MAX_SIDE): { width: number; height: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const long = Math.max(w, h);
  if (long <= cap) return { width: w, height: h };
  const s = cap / long;
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

// --- Secim ve butce --------------------------------------------------------------------

/** Varsayilan secim: her tasarim icin ilk uyumlu mockup'i (isler zaten tasarim, sonra mockup sirasinda). En fazla `max` adet. */
export function defaultSelection(jobs: readonly Pick<RenderJob, "key" | "designId">[], max: number = MAX_LISTING_IMAGES): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const j of jobs) {
    if (seen.has(j.designId)) continue;
    seen.add(j.designId);
    out.push(j.key);
    if (out.length >= max) break;
  }
  return out;
}

export type Budget = {
  limit: number;
  fixed: number;
  selected: number;
  total: number;
  /** Mockup icin ayrilabilecek en fazla yer (sabit fotograflar dusuldukten sonra) */
  slots: number;
  remaining: number;
  over: boolean;
};

/** Etsy ilan basina en fazla 20 gorsel kabul eder: secilen mockup + sabit fotograflar. Video ayri sayilir. */
export function listingBudget(fixedCount: number, selectedCount: number, limit: number = MAX_LISTING_IMAGES): Budget {
  const fixed = Math.max(0, fixedCount);
  const selected = Math.max(0, selectedCount);
  const total = fixed + selected;
  const slots = Math.max(0, limit - fixed);
  return { limit, fixed, selected, total, slots, remaining: Math.max(0, limit - total), over: total > limit };
}

export type OrderedImage<M, F> = { kind: "mockup"; item: M } | { kind: "fixed"; item: F };

/** Ilan gorsel sirasi: sabit fotograflar mockup'lardan once ya da sonra. */
export function composeListingImages<M, F>(mockups: readonly M[], fixed: readonly F[], position: "before" | "after"): OrderedImage<M, F>[] {
  const m = mockups.map((item): OrderedImage<M, F> => ({ kind: "mockup", item }));
  const f = fixed.map((item): OrderedImage<M, F> => ({ kind: "fixed", item }));
  return position === "before" ? [...f, ...m] : [...m, ...f];
}

/** Dizide bir ogeyi yukari/asagi tasir (sinir disindaysa degismeden doner). */
export function moveItem<T>(arr: readonly T[], index: number, dir: -1 | 1): T[] {
  const j = index + dir;
  if (index < 0 || index >= arr.length || j < 0 || j >= arr.length) return [...arr];
  const next = [...arr];
  [next[index], next[j]] = [next[j], next[index]];
  return next;
}

// --- Dosya adlari ----------------------------------------------------------------------

/**
 * `<SKU> - <tasarim no> - <renk> - <gorunum>.jpg` (yasak karakterler temizlenir). `taken` kume (kucuk harfli adlar)
 * ile cakisirsa ` - 2`, ` - 3`... eklenir. Secilen ad `taken`e eklenir.
 */
export function generatedFileName(sku: string, designNumber: number, color: string, view: string, taken: Set<string>): string {
  const base = `${sanitizeName(sku, 40) || "SKU"} - ${designNumber} - ${sanitizeName(color) || "Renk"} - ${sanitizeName(view) || "Görünüm"}`;
  let name = `${base}.jpg`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} - ${n}.jpg`;
  taken.add(name.toLowerCase());
  return name;
}
