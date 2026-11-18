// Mockup sayfasi on secimi: /mockup?section=<id>&skus=<id,id>. Saf fonksiyonlar (istemci/sunucu).

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_PRESELECT = 50;

/** `skus` parametresini (virgullu liste) temiz, tekrarsiz kimlik listesine cevirir; gecersiz parcalar atilir. */
export function parseSkuIdsParam(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value.join(",") : (value ?? "");
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const id = part.trim();
    if (ID_RE.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= MAX_PRESELECT) break;
  }
  return out;
}

/** Bilinen (sunucuda dogrulanmis) kimliklerle kesistirir; bilinmeyenler yok sayilir. Sira istek sirasi. */
export function filterKnownIds(requested: readonly string[], known: Iterable<string>): string[] {
  const set = new Set(known);
  return requested.filter((id) => set.has(id));
}

export function mockupHref(sectionId: string, skuIds: readonly string[]): string {
  const q = new URLSearchParams({ section: sectionId });
  if (skuIds.length > 0) q.set("skus", skuIds.join(","));
  return `/mockup?${q.toString()}`;
}
