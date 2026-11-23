// Mockup adiminda profillerin akilli on secimi. Saf fonksiyonlar (istemci/sunucu ortak).

export type ProfileUsage = { profileId: string; count: number };
export type PreselectSource = "remembered" | "section" | "only" | "none";

export const LAST_PROFILES_KEY_PREFIX = "etsy.mockup.lastProfiles.";

export const lastProfilesKey = (sectionId: string | null): string => `${LAST_PROFILES_KEY_PREFIX}${sectionId ?? "-"}`;

/** localStorage'daki degeri (JSON dizi) guvenle okur; bozuksa bos dizi. */
export function parseRemembered(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * On secim sirasi:
 *  1) bu bolumde en son kullanilan profiller (tarayici hafizasi),
 *  2) bu bolumdeki ilanlarda daha once kullanilan profiller (kullanim sayisina gore),
 *  3) tek aktif profil varsa o,
 *  4) hicbiri.
 * Yalnizca aktif profiller doner; en fazla `max` tane.
 */
export function preselectProfiles(opts: {
  activeIds: readonly string[];
  remembered?: readonly string[];
  usage?: readonly ProfileUsage[];
  max?: number;
}): { ids: string[]; source: PreselectSource } {
  const active = new Set(opts.activeIds);
  const max = opts.max ?? 10;
  const cap = (ids: string[]) => ids.slice(0, max);

  const remembered = [...new Set(opts.remembered ?? [])].filter((id) => active.has(id));
  if (remembered.length > 0) return { ids: cap(remembered), source: "remembered" };

  const used = (opts.usage ?? [])
    .filter((u) => active.has(u.profileId) && u.count > 0)
    .sort((a, b) => b.count - a.count || a.profileId.localeCompare(b.profileId))
    .map((u) => u.profileId);
  if (used.length > 0) return { ids: cap([...new Set(used)]), source: "section" };

  if (opts.activeIds.length === 1) return { ids: [opts.activeIds[0]], source: "only" };
  return { ids: [], source: "none" };
}
