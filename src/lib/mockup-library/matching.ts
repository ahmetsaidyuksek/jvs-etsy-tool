// Profil <-> kutuphane eslestirmesinin SAF mantigi (istemci ve sunucu ortak): otomatik eslestirme plani, gruplama, eksik renkler, sira.
import { colorKey, effectiveColorValue } from "./types";

/** Profilin bir kutuphane mockup'ina baglantisi (DTO). colorValue: elle gecersiz kilma (null = mockup rengi adi). */
export type ProfileLinkDTO = { mockupId: string; colorValue: string | null; rank: number; /** "Ana gorsel" (profil + etkin renk basina en fazla bir tane) */ isPrimary?: boolean };
export type MatchMockup = { id: string; colorName: string; status: string };

/** Profil rengine baglarken saklanacak deger: mockup rengi adi AYNIYSA null (ad eslesmesi), degilse profil rengi (gecersiz kilma). */
export const overrideFor = (profileColor: string, mockupColorName: string): string | null => (profileColor === mockupColorName ? null : profileColor);

export type AutoMatchItem = { mockupId: string; colorValue: string; override: string | null };

/**
 * Otomatik eslestirme: rengi (buyuk/kucuk harf ve bosluk duyarsiz) profil renk degerine esit, yuklenmis ve bu profile
 * henuz bagli OLMAYAN kutuphane mockup'lari. Profil renkleri sirasinda, mockup'lar verilen sirada. Ad birebir ayniysa override null,
 * yalnizca harf farki varsa override = profil rengi (cozumleme birebir karsilastirir).
 */
export function planAutoMatch(profileColors: readonly string[], mockups: readonly MatchMockup[], linkedIds: ReadonlySet<string>): AutoMatchItem[] {
  const out: AutoMatchItem[] = [];
  const claimed = new Set<string>();
  const seenColors = new Set<string>();
  for (const color of profileColors) {
    const key = colorKey(color);
    if (seenColors.has(key)) continue;
    seenColors.add(key);
    for (const m of mockups) {
      if (m.status !== "uploaded" || linkedIds.has(m.id) || claimed.has(m.id) || colorKey(m.colorName) !== key) continue;
      claimed.add(m.id);
      out.push({ mockupId: m.id, colorValue: color, override: overrideFor(color, m.colorName) });
    }
  }
  return out;
}

/** Plani renk degerine gore gruplar (renk sirasi korunur). */
export function groupPlanByColor(plan: readonly AutoMatchItem[]): { colorValue: string; mockupIds: string[] }[] {
  const out: { colorValue: string; mockupIds: string[] }[] = [];
  for (const it of plan) {
    const g = out.find((x) => x.colorValue === it.colorValue);
    if (g) g.mockupIds.push(it.mockupId);
    else out.push({ colorValue: it.colorValue, mockupIds: [it.mockupId] });
  }
  return out;
}

const byRank = <T extends { rank: number; mockupId: string }>(a: T, b: T) => a.rank - b.rank || (a.mockupId < b.mockupId ? -1 : a.mockupId > b.mockupId ? 1 : 0);

/** Baglantilari (rank, kimlik) sirasinda dondurur. */
export const sortLinks = <T extends { rank: number; mockupId: string }>(links: readonly T[]): T[] => [...links].sort(byRank);

/**
 * Bir mockup'in baglantisini AYNI renk grubu icinde bir adim yukari/asagi alir. Donus: tum baglantilarin yeni sirasi (mockup kimlikleri);
 * sunucu bunu 1..n sira numarasi olarak yazar. `groupOf` baglantinin grubunu (etkin renk) verir.
 */
export function reorderWithinGroup(links: readonly ProfileLinkDTO[], groupOf: (l: ProfileLinkDTO) => string, mockupId: string, dir: "up" | "down"): string[] {
  const all = sortLinks(links);
  const ids = all.map((l) => l.mockupId);
  const me = all.find((l) => l.mockupId === mockupId);
  if (!me) return ids;
  const g = groupOf(me);
  const idxs = all.map((l, i) => (groupOf(l) === g ? i : -1)).filter((i) => i >= 0);
  const pos = idxs.findIndex((i) => all[i].mockupId === mockupId);
  const swapWith = dir === "up" ? pos - 1 : pos + 1;
  if (swapWith < 0 || swapWith >= idxs.length) return ids;
  [ids[idxs[pos]], ids[idxs[swapWith]]] = [ids[idxs[swapWith]], ids[idxs[pos]]];
  return ids;
}

/** Profil renkleri icin YUKLENMIS mockup'u olmayanlar (profil renkleri sirasinda; etkin renk birebir karsilastirilir). */
export function missingColors(profileColors: readonly string[], links: readonly ProfileLinkDTO[], mockups: ReadonlyMap<string, MatchMockup>): string[] {
  const have = new Set<string>();
  for (const l of links) {
    const m = mockups.get(l.mockupId);
    if (m && m.status === "uploaded") have.add(effectiveColorValue(l.colorValue, m.colorName));
  }
  return profileColors.filter((c) => !have.has(c));
}

/**
 * "Ana gorsel" kurali: profil + ETKIN RENK basina en fazla bir tane. `mockupId` ana yapilirken ayni renk grubundaki digerlerinin
 * isaretini kaldirmak icin kimlikleri doner (kendisi haric). `groupOf` baglantinin grubunu (etkin renk) verir.
 */
export function primaryClearIds(links: readonly ProfileLinkDTO[], groupOf: (l: ProfileLinkDTO) => string, mockupId: string): string[] {
  const me = links.find((l) => l.mockupId === mockupId);
  if (!me) return [];
  const g = groupOf(me);
  return links.filter((l) => l.mockupId !== mockupId && l.isPrimary && groupOf(l) === g).map((l) => l.mockupId);
}
