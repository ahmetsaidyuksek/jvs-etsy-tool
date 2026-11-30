// Profil <-> kutuphane mockup baglantilarinin SAF cozumlemesi (mockup uretimi ve profil gorunumu ortak kullanir).
import { parsePrintAreas, type PrintArea } from "@/lib/mockups/geometry";
import { mockupFieldsOf } from "@/lib/profile-media/types";
import { effectiveColorValue } from "./types";

export type LinkedMockupInput = {
  linkColorValue: string | null;
  linkRank: number;
  /** "Ana gorsel" (profil baglantisi) */
  linkIsPrimary?: boolean;
  mockup: {
    id: string;
    colorName: string;
    status: string;
    driveFileId: string | null;
    viewLabel: string;
    width: number | null;
    height: number | null;
    printAreas: string;
    createdAt: Date | number;
    garmentType?: string;
    modelIds?: string;
    genders?: string;
    placements?: string;
    views?: string;
    viewNote?: string;
  };
};

export type ResolvedMockup = {
  id: string;
  driveFileId: string;
  /** Profilde hizmet ettigi renk degeri (baglanti degeri ya da mockup rengi adi) */
  colorValue: string;
  viewLabel: string;
  rank: number;
  width: number | null;
  height: number | null;
  printAreas: PrintArea[];
  /** Mockup'in Tisort turu (bos = her yerde kullanilir) ve cinsiyet/tasarim yeri/gorunum secimleri (mockup sayfasi filtreleri) */
  garmentType: string;
  /** Bagli katalog modelleri (bos = tur kurali) */
  modelIds: string[];
  genders: string[];
  placements: string[];
  views: string[];
  /** Bu profilde "Ana gorsel" (mockup sayfasinda ilanda ilk siraya konur) */
  isPrimary: boolean;
};

const idList = (raw: string | undefined): string[] => {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

const t = (d: Date | number) => (typeof d === "number" ? d : d.getTime());

/** Yalnizca yuklenmis (Drive'da) mockup'lar; sira: baglanti sirasi, olusturma, kimlik. Kimlik tekrarsiz. */
export function resolveLinkedMockups(links: readonly LinkedMockupInput[]): ResolvedMockup[] {
  const sorted = [...links].sort((a, b) => a.linkRank - b.linkRank || t(a.mockup.createdAt) - t(b.mockup.createdAt) || (a.mockup.id < b.mockup.id ? -1 : a.mockup.id > b.mockup.id ? 1 : 0));
  const seen = new Set<string>();
  const out: ResolvedMockup[] = [];
  for (const l of sorted) {
    const m = l.mockup;
    if (m.status !== "uploaded" || !m.driveFileId || seen.has(m.id)) continue;
    seen.add(m.id);
    const f = mockupFieldsOf({ viewLabel: m.viewLabel, viewNote: m.viewNote ?? "", genders: m.genders ?? "[]", placements: m.placements ?? "[]", views: m.views ?? "[]" });
    out.push({
      id: m.id,
      driveFileId: m.driveFileId,
      colorValue: effectiveColorValue(l.linkColorValue, m.colorName),
      viewLabel: m.viewLabel,
      rank: l.linkRank,
      width: m.width,
      height: m.height,
      printAreas: parsePrintAreas(m.printAreas),
      garmentType: m.garmentType ?? "",
      modelIds: idList(m.modelIds),
      genders: [...f.genders],
      placements: [...f.placements],
      views: [...f.views],
      isPrimary: l.linkIsPrimary === true,
    });
  }
  return out;
}

/** Profilin renk degerlerinden hangileri icin yuklenmis mockup yok (profil renkleri sirasinda). */
export function colorsWithoutMockup(profileColors: readonly string[], resolved: readonly { colorValue: string }[]): string[] {
  const have = new Set(resolved.map((r) => r.colorValue));
  return profileColors.filter((c) => !have.has(c));
}
