// Bos mockup "Tisort turu" <-> profil bedeni eslesmesi (SAF; istemci ve sunucu ortak).
//
// Kural: beden benzeri varyasyonun (renk olmayan ilk varyasyon) degerleri tur ile baslayabilir ("Long Sleeve / M").
// Turu bos mockup HER YERDE kullanilir. Turu dolu mockup, profilin beden degerlerinden en az biri o turla basliyorsa (buyuk/kucuk
// harf duyarsiz) kullanilir; hicbiriyle baslamiyorsa o profilde atlanir.
// Guvenlik: profilin bedenleri hicbir bilinen tur onekini TASIMIYORSA (ornegin "S", "M", "L") profil turle ayirmaz; hicbir mockup elenmez.

const norm = (s: string): string => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");

/** `value`, `type` ile baslar mi (kelime siniri: tur'un ardindan harf/rakam gelmemeli; "Hoodie" != "Hoodies"). */
export function startsWithType(value: string, type: string): boolean {
  const v = norm(value);
  const t = norm(type);
  if (!t || !v.startsWith(t)) return false;
  const next = v.charAt(t.length);
  return next === "" || !/[\p{L}\p{N}]/u.test(next);
}

/** Profilin beden degerlerinden en az biri verilen turlerden biriyle basliyor mu (profil turle ayiriyor mu). */
export function sizesCarryGarmentTypes(sizeValues: readonly string[], types: readonly string[]): boolean {
  return sizeValues.some((s) => types.some((t) => startsWithType(s, t)));
}

/** Tek mockup turu bu profilde kullanilabilir mi. `knownTypes`: Ayarlar'daki + kutuphanedeki bilinen turler. */
export function garmentTypeAllowed(garmentType: string, sizeValues: readonly string[], knownTypes: readonly string[]): boolean {
  if (!garmentType.trim()) return true;
  if (!sizesCarryGarmentTypes(sizeValues, [...knownTypes, garmentType])) return true; // profil turle ayirmiyor
  return sizeValues.some((s) => startsWithType(s, garmentType));
}

/** Mockup'lari turlerine gore ayirir; `excludedTypes` elenenlerin benzersiz turleridir (ilk gorulme sirasinda). */
export function splitByGarmentType<T extends { garmentType: string }>(
  items: readonly T[],
  sizeValues: readonly string[],
  knownTypes: readonly string[],
): { allowed: T[]; excluded: T[]; excludedTypes: string[] } {
  const known = [...knownTypes, ...items.map((i) => i.garmentType)].filter((t) => t.trim());
  const allowed: T[] = [];
  const excluded: T[] = [];
  const types: string[] = [];
  for (const it of items) {
    if (garmentTypeAllowed(it.garmentType, sizeValues, known)) allowed.push(it);
    else {
      excluded.push(it);
      if (!types.some((t) => norm(t) === norm(it.garmentType))) types.push(it.garmentType.trim());
    }
  }
  return { allowed, excluded, excludedTypes: types };
}

/** Mockup sayfasi notu: "Long Sleeve mockup'ı bu profilde Long Sleeve bedeni olmadığı için atlandı". */
export function garmentSkipNote(type: string): string {
  return `${type} mockup'ı bu profilde ${type} bedeni olmadığı için atlandı.`;
}
