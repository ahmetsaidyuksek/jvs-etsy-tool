// Profil <-> kutuphane mockup baglantilarinin SAF cozumlemesi (mockup uretimi ve profil gorunumu ortak kullanir).
import { parsePrintAreas, type PrintArea } from "@/lib/mockups/geometry";
import { effectiveColorValue } from "./types";

export type LinkedMockupInput = {
  linkColorValue: string | null;
  linkRank: number;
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
    out.push({
      id: m.id,
      driveFileId: m.driveFileId,
      colorValue: effectiveColorValue(l.linkColorValue, m.colorName),
      viewLabel: m.viewLabel,
      rank: l.linkRank,
      width: m.width,
      height: m.height,
      printAreas: parsePrintAreas(m.printAreas),
    });
  }
  return out;
}

/** Profilin renk degerlerinden hangileri icin yuklenmis mockup yok (profil renkleri sirasinda). */
export function colorsWithoutMockup(profileColors: readonly string[], resolved: readonly { colorValue: string }[]): string[] {
  const have = new Set(resolved.map((r) => r.colorValue));
  return profileColors.filter((c) => !have.has(c));
}
