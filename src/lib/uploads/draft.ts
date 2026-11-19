// Yükleme taslağı (SKU -> tasarımlar -> dosyalar) için saf durum işlemleri. İstemci bileşeni `F` olarak File tutar;
// burada dosya baytlarına dokunulmaz, böylece mantık Node'da test edilebilir.
import type { InkTone } from "@/lib/profiles/types";
import { EXTRA_ROLES, type ExtraRole } from "@/lib/design-roles";
import { chunk, groupByFolder, naturalCompare, parseFileName } from "./grouping";

export type DraftFile<F> = { id: string; handle: F; name: string };
export type DraftDesign<F> = {
  id: string;
  /** Arka/kol eşleştirme anahtarı: ön dosya adından rol belirteci atılmış hali */
  key: string;
  inkTone: InkTone;
  toneTouched: boolean;
  front: DraftFile<F>;
} & { [R in ExtraRole]: DraftFile<F> | null };
export type DraftSku<F> = { id: string; sectionId: string; sectionTouched: boolean; designs: DraftDesign<F>[] };
export type Orphan<F> = DraftFile<F> & { role: ExtraRole; key: string };
export type DraftState<F> = { skus: DraftSku<F>[]; orphans: Orphan<F>[] };

export const emptyDraft = <F,>(): DraftState<F> => ({ skus: [], orphans: [] });

type IdGen = (prefix: string) => string;

export type AddOpts = {
  sectionId: string;
  inkTone: InkTone;
  newId: IdGen;
  /** Verilirse her ön dosya bu SKU'ya yeni tasarım olarak eklenir (yoksa her ön dosya kendi SKU'su olur) */
  intoSkuId?: string;
  /** Verilirse eslestirme anahtari bu kapsamla oneklenir (klasor birakma: farkli klasordeki ayni ad ayni tasarim olmaz) */
  keyScope?: (file: DraftFile<unknown>) => string;
};

const emptyExtras = <F,>() => Object.fromEntries(EXTRA_ROLES.map((r) => [r, null])) as { [R in ExtraRole]: DraftFile<F> | null };

function newDesign<F>(file: DraftFile<F>, key: string, opts: AddOpts): DraftDesign<F> {
  return { id: opts.newId("d"), key, inkTone: opts.inkTone, toneTouched: false, front: file, ...emptyExtras<F>() };
}

/**
 * Yeni dosyaları ekler. Ön (veya belirteçsiz) her dosya yeni bir tasarım olur (varsayılan: kendi SKU'su).
 * Arka/kol dosyaları adı eşleşen, o rolü boş tasarıma bağlanır; eşleşme yoksa "eşleşmeyen" listesine düşer.
 */
export function addFiles<F>(state: DraftState<F>, files: DraftFile<F>[], opts: AddOpts): DraftState<F> {
  const skus = state.skus.map((s) => ({ ...s, designs: s.designs.map((d) => ({ ...d })) }));
  const orphans = [...state.orphans];
  const parsed = files.map((f) => {
    const p = parseFileName(f.name);
    const scope = opts.keyScope?.(f as DraftFile<unknown>);
    return { f, p: scope ? { ...p, key: `${scope}\u0000${p.key}` } : p };
  });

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
    if (p.role === null || p.role === "front") continue;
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
export function setDesignFile<F>(state: DraftState<F>, designId: string, role: ExtraRole, file: DraftFile<F> | null): DraftState<F> {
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
  return state.skus.reduce((n, s) => n + s.designs.reduce((m, d) => m + 1 + EXTRA_ROLES.filter((r) => d[r]).length, 0), 0);
}

// --- Klasor bazli yeniden gruplama ve duzenleme -------------------------------------------

/**
 * Klasor bilgisi olan (folderOf != null) tasarimlari SKU'lardan cikarip yeniden gruplar. perFolder: her klasor ayri SKU;
 * degilse hepsi tek SKU. Her grup `maxPerSku` tasarimlik SKU'lara bolunur (tasma uyarisi `notices` icinde).
 * Klasoru olmayan tasarimlar oldugu SKU'da kalir. Grup ici sira: on dosya adina gore dogal sira.
 */
export function regroupByFolder<F>(
  state: DraftState<F>,
  folderOf: (d: DraftDesign<F>) => string | null,
  o: { perFolder: boolean; maxPerSku: number; newId: IdGen },
): { state: DraftState<F>; notices: string[] } {
  const pulled: DraftDesign<F>[] = [];
  let template: DraftSku<F> | null = null;
  const kept: DraftSku<F>[] = [];
  for (const s of state.skus) {
    const stay = s.designs.filter((d) => folderOf(d) === null);
    const out = s.designs.filter((d) => folderOf(d) !== null);
    if (out.length > 0 && !template) template = s;
    pulled.push(...out);
    if (stay.length > 0) kept.push({ ...s, designs: stay });
  }
  if (pulled.length === 0 || !template) return { state, notices: [] };
  const sorted = [...pulled].sort((a, b) => naturalCompare(a.front.name, b.front.name));
  const notices: string[] = [];
  const created: DraftSku<F>[] = [];
  for (const g of groupByFolder(sorted, (d) => folderOf(d) ?? "", o.perFolder)) {
    const parts = chunk(g.items, o.maxPerSku);
    if (parts.length > 1) {
      const label = g.folder ? `"${g.folder.split("/").pop()}" klasörü` : "Klasör";
      notices.push(`${label} ${g.items.length} tasarım içeriyor; SKU başına en fazla ${o.maxPerSku} olabildiği için ${parts.length} SKU'ya bölündü.`);
    }
    for (const designs of parts) {
      created.push({ id: o.newId("s"), sectionId: template.sectionId, sectionTouched: template.sectionTouched, designs });
    }
  }
  return { state: { ...state, skus: [...kept, ...created] }, notices };
}

function locateFile<F>(state: DraftState<F>, fileId: string) {
  for (const s of state.skus) {
    for (const d of s.designs) {
      if (d.front.id === fileId) return { design: d, role: "front" as const, file: d.front };
      for (const r of EXTRA_ROLES) {
        const file = d[r];
        if (file?.id === fileId) return { design: d, role: r, file };
      }
    }
  }
  return null;
}

/**
 * Dosyayı başka bir tasarımın boş arka/kol yuvasına taşır. Ön dosya yalnızca tasarımda başka dosya yoksa taşınabilir
 * (tasarım birleştirme: kaynak tasarım kalkar). Hedef yuva boş değilse durum değişmez.
 */
export function moveFile<F>(state: DraftState<F>, fileId: string, targetDesignId: string, targetRole: ExtraRole): DraftState<F> {
  const src = locateFile(state, fileId);
  const target = findDesign(state, targetDesignId);
  if (!src || !target || src.design.id === targetDesignId || target.design[targetRole] !== null) return state;
  if (src.role === "front" && EXTRA_ROLES.some((r) => src.design[r])) return state;
  const moved: DraftFile<F> = { id: src.file.id, handle: src.file.handle, name: src.file.name };
  let next = state;
  if (src.role === "front") next = removeDesign(next, src.design.id);
  else next = setDesignFile(next, src.design.id, src.role, null);
  return setDesignFile(next, targetDesignId, targetRole, moved);
}

/** Aynı tasarımda arka <-> kol rolünü değiştirir (hedef yuva boşsa). */
export function changeFileRole<F>(state: DraftState<F>, designId: string, from: ExtraRole, to: ExtraRole): DraftState<F> {
  const found = findDesign(state, designId);
  if (!found || from === to || !found.design[from] || found.design[to]) return state;
  const file = found.design[from]!;
  return setDesignFile(setDesignFile(state, designId, from, null), designId, to, file);
}

/** Tasarımın arka/kol dosyasını ayırıp aynı SKU'da kendi (ön dosyalı) tasarımı yapar (kaynağın hemen sonrasına). */
export function detachFile<F>(state: DraftState<F>, designId: string, role: ExtraRole, newDesignId: string): DraftState<F> {
  const found = findDesign(state, designId);
  const file = found?.design[role];
  if (!found || !file) return state;
  const src = found.design;
  const design: DraftDesign<F> = {
    id: newDesignId,
    key: parseFileName(file.name).key,
    inkTone: src.inkTone,
    toneTouched: false,
    front: file,
    ...emptyExtras<F>(),
  };
  return {
    ...state,
    skus: state.skus.map((s) => {
      if (s.id !== found.sku.id) return s;
      const designs = s.designs.flatMap((d) => (d.id === designId ? [{ ...d, [role]: null }, design] : [d]));
      return { ...s, designs };
    }),
  };
}

/** Tasarımı başka bir SKU'nun sonuna taşır (hedef doluysa durum değişmez); kaynak SKU boşalırsa kalkar. */
export function moveDesignToSku<F>(state: DraftState<F>, designId: string, targetSkuId: string, maxPerSku: number): DraftState<F> {
  const found = findDesign(state, designId);
  const target = state.skus.find((s) => s.id === targetSkuId);
  if (!found || !target || found.sku.id === targetSkuId || target.designs.length >= maxPerSku) return state;
  const skus = state.skus
    .map((s) => {
      if (s.id === found.sku.id) return { ...s, designs: s.designs.filter((d) => d.id !== designId) };
      if (s.id === targetSkuId) return { ...s, designs: [...s.designs, found.design] };
      return s;
    })
    .filter((s) => s.designs.length > 0);
  return { ...state, skus };
}
