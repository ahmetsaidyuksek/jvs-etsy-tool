/** Sekme cubugu icin saf yardimcilar (hash <-> sekme, hata sekmesi, ok tusu gezintisi). */

export type TabRef = { id: string; /** Bu sekmenin icindeki eleman id'leri (#fiyat gibi) */ anchors?: readonly string[] };

/** "#Genel%20x" -> "Genel x" (basindaki # atilir; bozuk kodlama oldugu gibi kalir). */
export function hashToId(hash: string): string {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Hash'in gosterdigi sekme: once sekme id'si, sonra bildirilen ic anchor'lar. Yoksa null. */
export function resolveTabFromHash(hash: string, tabs: readonly TabRef[]): string | null {
  const id = hashToId(hash);
  if (!id) return null;
  const direct = tabs.find((t) => t.id === id);
  if (direct) return direct.id;
  const viaAnchor = tabs.find((t) => t.anchors?.includes(id));
  return viaAnchor ? viaAnchor.id : null;
}

/** Hash gecerli bir sekmeye cozuluyorsa o sekme, degilse varsayilan (yoksa ilk). */
export function pickInitialTab(hash: string, tabs: readonly TabRef[], defaultId?: string): string | null {
  const fromHash = resolveTabFromHash(hash, tabs);
  if (fromHash) return fromHash;
  if (defaultId && tabs.some((t) => t.id === defaultId)) return defaultId;
  return tabs[0]?.id ?? null;
}

/** Hatali (errorCount > 0) ilk sekme; yoksa null. Sira sekme sirasidir. */
export function firstErrorTab(tabs: readonly { id: string; errorCount?: number }[]): string | null {
  return tabs.find((t) => (t.errorCount ?? 0) > 0)?.id ?? null;
}

/** Ok/Home/End tusuna gore yeni sekme dizini (cevrimsel). Ilgisiz tus icin null. */
export function nextTabIndex(count: number, current: number, key: string): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (current + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
