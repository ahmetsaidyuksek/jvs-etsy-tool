// Yükleme taslağı (SKU -> tasarımlar -> dosyalar) için saf durum işlemleri. İstemci bileşeni `F` olarak File tutar;
// burada dosya baytlarına dokunulmaz, böylece mantık Node'da test edilebilir.
import type { InkTone } from "@/lib/profiles/types";
import { parseFileName } from "./grouping";

export type DraftFile<F> = { id: string; handle: F; name: string };
export type DraftDesign<F> = {
  id: string;
  /** Arka/kol eşleştirme anahtarı: ön dosya adından rol belirteci atılmış hali */
  key: string;
  inkTone: InkTone;
  toneTouched: boolean;
  front: DraftFile<F>;
  back: DraftFile<F> | null;
  sleeve: DraftFile<F> | null;
};
export type DraftSku<F> = { id: string; sectionId: string; sectionTouched: boolean; designs: DraftDesign<F>[] };
export type Orphan<F> = DraftFile<F> & { role: "back" | "sleeve"; key: string };
export type DraftState<F> = { skus: DraftSku<F>[]; orphans: Orphan<F>[] };

export const emptyDraft = <F,>(): DraftState<F> => ({ skus: [], orphans: [] });

type IdGen = (prefix: string) => string;

export type AddOpts = {
  sectionId: string;
  inkTone: InkTone;
  newId: IdGen;
  /** Verilirse her ön dosya bu SKU'ya yeni tasarım olarak eklenir (yoksa her ön dosya kendi SKU'su olur) */
  intoSkuId?: string;
};

function newDesign<F>(file: DraftFile<F>, key: string, opts: AddOpts): DraftDesign<F> {
  return { id: opts.newId("d"), key, inkTone: opts.inkTone, toneTouched: false, front: file, back: null, sleeve: null };
}

/**
 * Yeni dosyaları ekler. Ön (veya belirteçsiz) her dosya yeni bir tasarım olur (varsayılan: kendi SKU'su).
 * Arka/kol dosyaları adı eşleşen, o rolü boş tasarıma bağlanır; eşleşme yoksa "eşleşmeyen" listesine düşer.
 */
export function addFiles<F>(state: DraftState<F>, files: DraftFile<F>[], opts: AddOpts): DraftState<F> {
  const skus = state.skus.map((s) => ({ ...s, designs: s.designs.map((d) => ({ ...d })) }));
  const orphans = [...state.orphans];
  const parsed = files.map((f) => ({ f, p: parseFileName(f.name) }));

  for (const { f, p } of parsed) {
    if (p.role !== null && p.role !== "front") continue;
    const design = newDesign(f, p.key, opts);
    if (opts.intoSkuId) {
      // Hedef SKU henüz taslakta yoksa (var olan SKU'ya ekleme) bu kimlikle oluşturulur.
      let target = skus.find((s) => s.id === opts.intoSkuId);
      if (!target) {
        target = { id: opts.intoSkuId, sectionId: opts.sectionId, sectionTouched: false, designs: [] };
        skus.push(target);
      }
      target.designs.push(design);
    } else {
      skus.push({ id: opts.newId("s"), sectionId: opts.sectionId, sectionTouched: false, designs: [design] });
    }
  }
  for (const { f, p } of parsed) {
    if (p.role !== "back" && p.role !== "sleeve") continue;
    const role = p.role;
    const scope = opts.intoSkuId ? skus.filter((s) => s.id === opts.intoSkuId) : skus;
    const match = scope.flatMap((s) => s.designs).find((d) => d.key === p.key && d[role] === null);
    if (match) match[role] = f;
    else orphans.push({ ...f, role, key: p.key });
  }
  // Önceki eşleşmeyenler yeni gelen ön dosyalarla artık eşleşebilir.
  return reattachOrphans({ skus, orphans });
}

function reattachOrphans<F>(state: DraftState<F>): DraftState<F> {
  const orphans: Orphan<F>[] = [];
  for (const o of state.orphans) {
    const match = state.skus.flatMap((s) => s.designs).find((d) => d.key === o.key && d[o.role] === null);
    if (match) match[o.role] = { id: o.id, handle: o.handle, name: o.name };
    else orphans.push(o);
  }
  return { skus: state.skus, orphans };
}

export function findDesign<F>(state: DraftState<F>, designId: string) {
  for (const s of state.skus) {
    const i = s.designs.findIndex((d) => d.id === designId);
    if (i >= 0) return { sku: s, index: i, design: s.designs[i] };
  }
  return null;
}

/** Bir tasarımın arka/kol dosyasını ayarlar (null = kaldır). Ön dosya bu yolla değişmez. */
export function setDesignFile<F>(state: DraftState<F>, designId: string, role: "back" | "sleeve", file: DraftFile<F> | null): DraftState<F> {
  return {
    ...state,
    skus: state.skus.map((s) => ({ ...s, designs: s.designs.map((d) => (d.id === designId ? { ...d, [role]: file } : d)) })),
  };
}

export function attachOrphan<F>(state: DraftState<F>, orphanId: string, designId: string): DraftState<F> {
  const o = state.orphans.find((x) => x.id === orphanId);
  const found = findDesign(state, designId);
  if (!o || !found || found.design[o.role] !== null) return state;
  const next = setDesignFile(state, designId, o.role, { id: o.id, handle: o.handle, name: o.name });
  return { ...next, orphans: next.orphans.filter((x) => x.id !== orphanId) };
}

export function removeOrphan<F>(state: DraftState<F>, orphanId: string): DraftState<F> {
  return { ...state, orphans: state.orphans.filter((x) => x.id !== orphanId) };
}

/** Eşleşmeyen arka/kol dosyasını kendi ön dosyası sayıp tasarım yapar (hedef SKU verilmişse oraya, yoksa ayrı SKU). */
export function orphanToDesign<F>(state: DraftState<F>, orphanId: string, opts: AddOpts): DraftState<F> {
  const o = state.orphans.find((x) => x.id === orphanId);
  if (!o) return state;
  const design = newDesign({ id: o.id, handle: o.handle, name: o.name }, o.key, opts);
  const orphans = state.orphans.filter((x) => x.id !== orphanId);
  if (opts.intoSkuId) {
    const exists = state.skus.some((s) => s.id === opts.intoSkuId);
    const skus = exists
      ? state.skus.map((s) => (s.id === opts.intoSkuId ? { ...s, designs: [...s.designs, design] } : s))
      : [...state.skus, { id: opts.intoSkuId, sectionId: opts.sectionId, sectionTouched: false, designs: [design] }];
    return { orphans, skus };
  }
  return {
    skus: [...state.skus, { id: opts.newId("s"), sectionId: opts.sectionId, sectionTouched: false, designs: [design] }],
    orphans,
  };
}

/** Tasarımı kaldırır; SKU'da tasarım kalmazsa SKU da kaldırılır. */
export function removeDesign<F>(state: DraftState<F>, designId: string): DraftState<F> {
  return {
    ...state,
    skus: state.skus
      .map((s) => ({ ...s, designs: s.designs.filter((d) => d.id !== designId) }))
      .filter((s) => s.designs.length > 0),
  };
}

export function removeSku<F>(state: DraftState<F>, skuId: string): DraftState<F> {
  return { ...state, skus: state.skus.filter((s) => s.id !== skuId) };
}

/** Tasarımı SKU içinde yukarı (-1) / aşağı (+1) taşır. */
export function moveDesign<F>(state: DraftState<F>, designId: string, dir: -1 | 1): DraftState<F> {
  return {
    ...state,
    skus: state.skus.map((s) => {
      const i = s.designs.findIndex((d) => d.id === designId);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.designs.length) return s;
      const designs = [...s.designs];
      [designs[i], designs[j]] = [designs[j], designs[i]];
      return { ...s, designs };
    }),
  };
}

/**
 * Seçili SKU'ların tasarımlarını ilk seçilen SKU'da birleştirir (sıra korunur: SKU sırası, sonra tasarım sırası).
 * Diğer SKU'lar kaldırılır. En az iki SKU gerekir.
 */
export function mergeSkus<F>(state: DraftState<F>, skuIds: ReadonlySet<string>): DraftState<F> {
  const picked = state.skus.filter((s) => skuIds.has(s.id));
  if (picked.length < 2) return state;
  const first = picked[0];
  const merged: DraftSku<F> = { ...first, designs: picked.flatMap((s) => s.designs) };
  return {
    ...state,
    skus: state.skus.flatMap((s) => (s.id === first.id ? [merged] : skuIds.has(s.id) ? [] : [s])),
  };
}

/** Çok tasarımlı SKU'dan bir tasarımı ayırıp kendi SKU'su yapar (hemen sonrasına, aynı bölümle). */
export function splitDesign<F>(state: DraftState<F>, designId: string, newSkuId: string): DraftState<F> {
  const found = findDesign(state, designId);
  if (!found || found.sku.designs.length < 2) return state;
  const { sku, design } = found;
  const skus = state.skus.flatMap((s) =>
    s.id === sku.id
      ? [
          { ...s, designs: s.designs.filter((d) => d.id !== designId) },
          { id: newSkuId, sectionId: s.sectionId, sectionTouched: s.sectionTouched, designs: [design] },
        ]
      : [s],
  );
  return { ...state, skus };
}

export function countDesigns<F>(state: DraftState<F>): number {
  return state.skus.reduce((n, s) => n + s.designs.length, 0);
}

export function countFiles<F>(state: DraftState<F>): number {
  return state.skus.reduce((n, s) => n + s.designs.reduce((m, d) => m + 1 + (d.back ? 1 : 0) + (d.sleeve ? 1 : 0), 0), 0);
}
