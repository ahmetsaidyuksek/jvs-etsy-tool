// Katalog modeli <-> bos mockup eslemesi: SAF.
//  - Renk: mockup'in rengi (ortak liste) modelin renklerinden biri olmali.
//  - Tisort turu: mockup'ta tur bossa her modele uyar; doluysa modelin turu / Style adi / adiyla ayni urun grubunda olmali
//    (tisort-tee-T-Shirt, sweat-Sweatshirt, hoodie-kapusonlu, uzun kollu-Long Sleeve...).
//  - Model: mockup katalog modellerine baglanmissa (modelIds) YALNIZCA o modellere uyar; tur kurali atlanir.
//  - Baski kutusu: printAreas bos ("[]") ise mockup'a tasarim yerlestirilemez -> uyari.

const GROUPS: [string, RegExp][] = [
  ["longsleeve", /long\s*-?\s*sleeve|uzun\s*kollu/],
  ["hoodie", /hoodie|hooded|kap[uü][sş]onlu/],
  ["sweatshirt", /sweat|crewneck/],
  ["tank", /tank|atlet/],
  ["babytee", /baby\s*tee/],
  ["onesie", /onesie|bodysuit|z[iı]b[iı]n/],
  ["tshirt", /t\s*-?\s*shirt|\btee\b|ti[sş][oö]rt|k[iı]sa\s*kollu/],
];

/** Urun grubu (bilinmiyorsa normallestirilmis metin). */
export function garmentGroup(raw: string): string {
  const s = raw.trim().toLocaleLowerCase("tr");
  if (!s) return "";
  for (const [g, re] of GROUPS) if (re.test(s)) return g;
  return s.replace(/[^a-z0-9]+/g, "");
}

/** Mockup turu modele uyuyor mu? Tur bossa her zaman evet. */
export function garmentMatches(mockupType: string, model: { kind: string; name: string; label?: string }): boolean {
  const g = garmentGroup(mockupType);
  if (!g) return true;
  return [model.label ?? "", model.kind, model.name].some((x) => x.trim() && garmentGroup(x) === g);
}

export type MockupLite = { id: string; colorId: string; colorName: string; garmentType: string; modelIds?: string[]; fileName: string; hasBox: boolean };

export type ModelMockupStatus = {
  /** Modele uyan mockup kimlikleri (renk + tur) */
  matched: string[];
  /** Modelin hic uygun mockup'i olmayan renkleri */
  missingColors: string[];
  /** Uygun ama baski kutusu cizilmemis mockup'lar */
  noBox: { id: string; colorName: string; fileName: string }[];
  /** Renk basina durum (tablo): hazir = baski alanli mockup var; noBox = mockup var ama hicbirinde kutu yok; missing = mockup yok */
  rows: MockupColorRow[];
};

export type MockupColorState = "ready" | "noBox" | "missing";
export type MockupColorRow = { colorId: string; colorName: string; state: MockupColorState; mockups: number; withBox: number };

/** Mockup bu modele uyar mi: modele bagliysa kimlikle, degilse Tisort turu kuralıyla. */
export function mockupFitsModel(m: Pick<MockupLite, "garmentType" | "modelIds">, model: { id?: string; kind: string; name: string; label?: string }): boolean {
  if (m.modelIds && m.modelIds.length > 0) return !!model.id && m.modelIds.includes(model.id);
  return garmentMatches(m.garmentType, model);
}

export function modelMockupStatus(model: { id?: string; kind: string; name: string; label?: string; colors: { id: string; name: string }[] }, mockups: readonly MockupLite[]): ModelMockupStatus {
  const fit = mockups.filter((m) => model.colors.some((c) => c.id === m.colorId) && mockupFitsModel(m, model));
  const covered = new Set(fit.map((m) => m.colorId));
  return {
    matched: fit.map((m) => m.id),
    missingColors: model.colors.filter((c) => !covered.has(c.id)).map((c) => c.name),
    noBox: fit.filter((m) => !m.hasBox).map((m) => ({ id: m.id, colorName: m.colorName, fileName: m.fileName })),
    rows: model.colors.map((c) => {
      const mine = fit.filter((m) => m.colorId === c.id);
      const withBox = mine.filter((m) => m.hasBox).length;
      return { colorId: c.id, colorName: c.name, state: mine.length === 0 ? "missing" : withBox > 0 ? "ready" : "noBox", mockups: mine.length, withBox };
    }),
  };
}

/** Kayitli printAreas JSON'unda en az bir kutu var mi? */
export function hasPrintBox(raw: string | null | undefined): boolean {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) && v.length > 0;
  } catch {
    return false;
  }
}
