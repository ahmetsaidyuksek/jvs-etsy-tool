// Genel varyasyon formunun durumu: saf yardimcilar (React yok). Form metinleri (dolar string) <-> VariationsInput / VariationModel.
//
// Kimlik: her deger satiri kararli bir `key` tasir; kombinasyon ayarlari deger anahtarlarindan olusan SIRALI kimlikle saklanir
// (comboId). Anahtarlar tum varyasyonlarda benzersiz oldugundan kimlik varyasyon sirasindan BAGIMSIZDIR: varyasyonlari
// yeniden siralamak ya da bir degeri yeniden adlandirmak kombinasyon ayarlarini kaybettirmez. Kayit girdisine cevrilirken
// ("formToInput") anahtarlar varyasyon sirasiyla deger adlarina cevrilir.
import { VARIATION_OPTIONS_MAX, validateVariationValue } from "@/lib/etsy/limits";
import type { TemplateListingData } from "@/lib/templates/listing-template";
import type { PriceMatrixEntry } from "@/lib/listing-types";
import { enabledCount, listCells, makeResolver, productCount } from "@/lib/variations/combos";
import { modelLimitError, modelProductCap } from "@/lib/variations/limits";
import { groupOf, listGroups, priceModeIndex, shadeOf } from "@/lib/variations/model";
import type { VariationsInput } from "@/lib/variations/schema";
import { MAX_VARIATIONS, type BasePrice, type PriceMode, type Shade, type VariationModel } from "@/lib/variations/types";
import { centsOf, dollars, num } from "./money";
import { addToGroup, composeValue, groupValues, relabelValue, removeGroup, renameGroup } from "./variation-groups";

export const MAX_VALUES = VARIATION_OPTIONS_MAX;

export type VRow = { key: string; value: string; shade: Shade; price: string; cost: string };
export type MoneyPair = { price: string; cost: string };
export type VState = {
  /** Kararli kimlik (panel durumu icin) */
  key: string;
  name: string;
  isColor: boolean;
  rows: VRow[];
  /** Anahtar: grup adi */
  groups: Record<string, MoneyPair>;
};
export type ComboState = MoneyPair & { /** true = kombinasyon sunulmaz */ off?: boolean };
export type VarForm = {
  vars: VState[];
  mode: PriceMode;
  /** Anahtar: comboId(deger anahtarlari) */
  combos: Record<string, ComboState>;
};

export type TriState = "on" | "off" | "mixed";

let seq = 0;
export const newVKey = () => `v${++seq}`;

const filled = (s: string | undefined) => (s ?? "").trim() !== "";
const named = (v: VState) => v.rows.filter((r) => r.value.trim());

export const comboId = (rowKeys: readonly string[]): string => [...rowKeys].sort().join("|");

// --- Kurulum ---------------------------------------------------------------------------------

/** Panel kimlikleri: en fazla 3 varyasyon oldugundan sabit 3 "yuva". Kayitli panel durumu yuvaya bagli kalir. */
export const SLOT_KEYS = ["p0", "p1", "p2"] as const;

export function emptyVariation(name: string, isColor = false, key: string = newVKey()): VState {
  return { key, name, isColor, rows: [], groups: {} };
}

/** Yeni profil: bos Size + Color (renk) varyasyonu, "her kombinasyon" kipi (eski varsayilanla ayni). */
export function initialForm(): VarForm {
  return { vars: [emptyVariation("Size", false, SLOT_KEYS[0]), emptyVariation("Color", true, SLOT_KEYS[1])], mode: "all", combos: {} };
}

/** Kayitli modelden form. `mode`: cozulmus fiyat kipi (kayitli kip yoksa cikarilan). */
export function formFromModel(model: VariationModel, mode: PriceMode): VarForm {
  const vars: VState[] = model.variations.map((v, i) => ({
    key: SLOT_KEYS[i] ?? newVKey(),
    name: v.name,
    isColor: v.isColor,
    rows: v.values.map((x) => ({
      key: newVKey(),
      value: x.value,
      shade: shadeOf(x),
      price: dollars(x.priceCents ?? null),
      cost: dollars(x.costCents ?? null),
    })),
    groups: Object.fromEntries(v.groupPrices.map((g) => [g.group, { price: dollars(g.priceCents), cost: dollars(g.costCents) }])),
  }));
  const combos: Record<string, ComboState> = {};
  for (const c of model.combos) {
    if (c.keys.length !== vars.length) continue;
    const rowKeys = c.keys.map((k, i) => vars[i].rows.find((r) => r.value === k)?.key);
    if (rowKeys.some((k) => k === undefined)) continue;
    const st: ComboState = { price: dollars(c.priceCents), cost: dollars(c.costCents) };
    if (c.enabled === false) st.off = true;
    combos[comboId(rowKeys as string[])] = st;
  }
  return { vars, mode: normalizeMode(mode, vars.length), combos };
}

// --- Form -> girdi / model -------------------------------------------------------------------

function rowIndex(vars: readonly VState[]): Map<string, [number, string]> {
  const idx = new Map<string, [number, string]>();
  vars.forEach((v, i) => v.rows.forEach((r) => idx.set(r.key, [i, r.value.trim()])));
  return idx;
}

/** Kombinasyon kimligini varyasyon sirasiyla deger adlarina cevirir; cozulemezse (silinmis/bos deger) null. */
export function comboKeysOf(vars: readonly VState[], id: string, idx = rowIndex(vars)): string[] | null {
  const parts = id.split("|");
  if (parts.length !== vars.length) return null;
  const keys: (string | undefined)[] = Array.from({ length: vars.length }, () => undefined);
  for (const p of parts) {
    const e = idx.get(p);
    if (!e || keys[e[0]] !== undefined || !e[1]) return null;
    keys[e[0]] = e[1];
  }
  return keys.every((k) => k !== undefined) ? (keys as string[]) : null;
}

/** Kayit girdisi (DOLAR; zod semasi dogrular). Bos adli satirlar da gider (zod "deger bos" der). */
export function formToInput(form: VarForm): VariationsInput {
  const idx = rowIndex(form.vars);
  const combos: NonNullable<VariationsInput["combos"]> = [];
  for (const [id, c] of Object.entries(form.combos)) {
    if (!filled(c.price) && !filled(c.cost) && !c.off) continue;
    const keys = comboKeysOf(form.vars, id, idx);
    if (!keys) continue;
    combos.push({ keys, price: num(c.price), cost: num(c.cost), ...(c.off ? { enabled: false } : {}) });
  }
  return {
    variations: form.vars.map((v) => ({
      name: v.name,
      isColor: v.isColor,
      values: v.rows.map((r) => ({
        value: r.value,
        ...(v.isColor ? { shade: r.shade } : {}),
        price: num(r.price),
        cost: num(r.cost),
      })),
      groups: listGroups(v.rows.map((r) => ({ value: r.value.trim() })))
        .filter((g) => filled(v.groups[g]?.price) || filled(v.groups[g]?.cost))
        .map((g) => ({ group: g, price: num(v.groups[g].price), cost: num(v.groups[g].cost) })),
    })),
    priceMode: form.vars.length === 0 ? "none" : form.mode,
    combos,
  };
}

const posOrNull = (c: number | null) => (c != null && c > 0 ? c : null);

/** Canli hesap icin toleransli model (gecersiz sayilar bos sayilir; bos adli satirlar atilir). */
export function formToModel(form: VarForm): VariationModel {
  const idx = rowIndex(form.vars);
  const variations = form.vars.map((v) => {
    const rows = named(v);
    return {
      name: v.name.trim(),
      isColor: v.isColor,
      values: rows.map((r) => {
        const p = posOrNull(centsOf(r.price));
        const c = centsOf(r.cost);
        return {
          value: r.value.trim(),
          ...(v.isColor ? { shade: r.shade } : {}),
          ...(p != null ? { priceCents: p } : {}),
          ...(c != null && c >= 0 ? { costCents: c } : {}),
        };
      }),
      groupPrices: listGroups(rows.map((r) => ({ value: r.value.trim() })))
        .map((g) => ({
          group: g,
          priceCents: posOrNull(centsOf(v.groups[g]?.price ?? "")),
          costCents: centsOf(v.groups[g]?.cost ?? ""),
        }))
        .filter((g) => g.priceCents != null || g.costCents != null),
    };
  });
  const combos: VariationModel["combos"] = [];
  for (const [id, c] of Object.entries(form.combos)) {
    const p = posOrNull(centsOf(c.price));
    const cost = centsOf(c.cost);
    if (p == null && cost == null && !c.off) continue;
    const keys = comboKeysOf(form.vars, id, idx);
    if (!keys) continue;
    combos.push({ keys, priceCents: p, costCents: cost, ...(c.off ? { enabled: false as const } : {}) });
  }
  return { variations, priceMode: form.vars.length === 0 ? "none" : form.mode, combos };
}

export function baseOf(price: string, cost: string): BasePrice {
  return { priceCents: centsOf(price) ?? 0, costCents: centsOf(cost) };
}

// --- Fiyat kipi ------------------------------------------------------------------------------

export function normalizeMode(mode: PriceMode, count: number): PriceMode {
  if (count === 0) return "none";
  const k = priceModeIndex(mode);
  return k !== null && k >= count ? "none" : mode;
}

/** i. varyasyon silinince kip dizini (ink.ts dropVariation ile ayni kural). */
export function modeAfterDrop(mode: PriceMode, index: number): PriceMode {
  const k = priceModeIndex(mode);
  if (k === null) return mode;
  return k === index ? "none" : k > index ? `variation:${k - 1}` : mode;
}

/** Varyasyon from -> to tasininca kip dizini. */
export function modeAfterMove(mode: PriceMode, from: number, to: number): PriceMode {
  const k = priceModeIndex(mode);
  if (k === null) return mode;
  if (k === from) return `variation:${to}`;
  if (from < k && k <= to) return `variation:${k - 1}`;
  if (to <= k && k < from) return `variation:${k + 1}`;
  return mode;
}

export function modeItems(vars: readonly VState[]): { value: string; label: string }[] {
  return [
    { value: "none", label: "Değişmez (tek fiyat)" },
    ...vars.map((v, i) => ({ value: `variation:${i}`, label: `${v.name.trim() || `Varyasyon ${i + 1}`} varyasyonuna göre` })),
    { value: "all", label: "Tüm kombinasyonlara göre (her kombinasyon ayrı)" },
  ];
}

// --- Varyasyon islemleri ---------------------------------------------------------------------

/** Silinmis degerlere/gruplara ait kombinasyon ve grup ayarlarini temizler (anahtarlar benzersiz: silinen geri gelmez). */
export function pruneForm(form: VarForm): VarForm {
  const idx = rowIndex(form.vars);
  const combos: Record<string, ComboState> = {};
  for (const [id, c] of Object.entries(form.combos)) {
    const parts = id.split("|");
    const seen = new Set<number>();
    const ok = parts.length === form.vars.length && parts.every((p) => {
      const e = idx.get(p);
      if (!e || seen.has(e[0])) return false;
      seen.add(e[0]);
      return true;
    });
    if (ok) combos[id] = c;
  }
  const vars = form.vars.map((v) => {
    const present = new Set(listGroups(v.rows.map((r) => ({ value: r.value.trim() }))));
    const groups = Object.fromEntries(Object.entries(v.groups).filter(([g]) => present.has(g)));
    return Object.keys(groups).length === Object.keys(v.groups).length ? v : { ...v, groups };
  });
  return { ...form, vars, combos };
}

const NAME_SUGGESTIONS = ["Size", "Color", "Style", "Material", "Option"];

export function addVariation(form: VarForm): VarForm {
  if (form.vars.length >= MAX_VARIATIONS) return form;
  const used = new Set(form.vars.map((v) => v.name.trim().toLowerCase()));
  const name = NAME_SUGGESTIONS.find((n) => !used.has(n.toLowerCase())) ?? `Option ${form.vars.length + 1}`;
  // Kombinasyon kimlikleri deger sayisina bagli: yeni (bos) varyasyonla eski ayarlar anlamini yitirir
  return { ...form, vars: [...form.vars, emptyVariation(name, false, SLOT_KEYS.find((k) => !form.vars.some((v) => v.key === k)))], combos: {} };
}

/** i. varyasyonu siler: kip dizini uyarlanir, kombinasyon ayarlari temizlenir (ink.ts dropVariation ile ayni). */
export function removeVariation(form: VarForm, index: number): VarForm {
  if (index < 0 || index >= form.vars.length) return form;
  const vars = form.vars.filter((_, i) => i !== index);
  return { vars, mode: normalizeMode(modeAfterDrop(form.mode, index), vars.length), combos: {} };
}

export function moveVariation(form: VarForm, from: number, to: number): VarForm {
  if (from === to || to < 0 || to >= form.vars.length || from < 0 || from >= form.vars.length) return form;
  const vars = [...form.vars];
  const [v] = vars.splice(from, 1);
  vars.splice(to, 0, v);
  // Kombinasyon kimlikleri siradan bagimsiz: ayar kaybi yok
  return { ...form, vars, mode: modeAfterMove(form.mode, from, to) };
}

export function updateVariation(form: VarForm, index: number, fn: (v: VState) => VState): VarForm {
  return pruneForm({ ...form, vars: form.vars.map((v, i) => (i === index ? fn(v) : v)) });
}

/** Renk isareti: en fazla bir varyasyon; renk olunca her deger ton tasir (varsayilan acik). */
export function setIsColor(form: VarForm, index: number, isColor: boolean): VarForm {
  if (isColor && form.vars.some((v, i) => i !== index && v.isColor)) return form;
  return updateVariation(form, index, (v) => ({ ...v, isColor }));
}

export function variationHasData(v: VState): boolean {
  return v.rows.length > 0;
}

// --- Deger/grup islemleri --------------------------------------------------------------------

export type OpResult = { v: VState; error: string | null; skipped?: string[]; added?: number };

/** Grubun (null = grupsuz) sonuna deger(ler) ekler; her biri dogrulanir ve toplam sinir denetlenir. */
export function addValuesTo(v: VState, group: string | null, labels: readonly string[], shade: Shade = "light"): OpResult {
  const clean = labels.map((l) => l.trim()).filter(Boolean);
  for (const l of clean) {
    const bad = validateVariationValue(composeValue(group, l), `"${v.name || "Varyasyon"}" değeri`);
    if (bad) return { v, error: bad };
  }
  if (v.rows.length + clean.length > MAX_VALUES) return { v, error: `Bir varyasyonda en fazla ${MAX_VALUES} değer olabilir.` };
  const res = addToGroup(v.rows, group, clean, (value) => ({ key: newVKey(), value, shade, price: "", cost: "" }));
  return {
    v: { ...v, rows: res.rows },
    error: res.skipped.length ? `Zaten var, atlandı: ${res.skipped.join(", ")}` : null,
    skipped: res.skipped,
    added: res.added,
  };
}

/** Grup adini degistirir; o grubun fiyatlari da yeni ada tasinir. */
export function renameGroupIn(v: VState, from: string, to: string): OpResult {
  const name = to.trim();
  if (!name || name === from) return { v, error: null };
  if (name.includes("/")) return { v, error: "Grup adında / kullanılamaz." };
  const taken = groupValues(v.rows).some((g) => g.group !== null && g.group !== from && g.group.toLowerCase() === name.toLowerCase());
  if (taken) return { v, error: `"${name}" adında başka bir grup var.` };
  const rows = renameGroup(v.rows, from, name);
  const bad = rows.map((r) => validateVariationValue(r.value, `"${v.name || "Varyasyon"}" değeri`)).find((e) => e);
  if (bad) return { v, error: bad };
  const groups = { ...v.groups };
  if (groups[from]) {
    groups[name] = groups[from];
    delete groups[from];
  }
  return { v: { ...v, rows, groups }, error: null };
}

export function relabelRow(v: VState, key: string, label: string): VState {
  return { ...v, rows: relabelValue(v.rows, key, label) };
}

export function removeGroupFrom(v: VState, group: string | null): VState {
  return { ...v, rows: removeGroup(v.rows, group).rows };
}

export function removeRow(v: VState, key: string): VState {
  return { ...v, rows: v.rows.filter((r) => r.key !== key) };
}

export function setRowShade(v: VState, key: string, shade: Shade): VState {
  return { ...v, rows: v.rows.map((r) => (r.key === key ? { ...r, shade } : r)) };
}

export function setRowField(v: VState, key: string, field: "price" | "cost", value: string): VState {
  return { ...v, rows: v.rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)) };
}

export function setGroupField(v: VState, group: string, field: "price" | "cost", value: string): VState {
  const cur = v.groups[group] ?? { price: "", cost: "" };
  const next = { ...cur, [field]: value };
  const groups = { ...v.groups };
  if (!filled(next.price) && !filled(next.cost)) delete groups[group];
  else groups[group] = next;
  return { ...v, groups };
}

/** Grup basligi toplu doldurma: grubun tum degerlerinin kendi fiyati bos birakilir (grup fiyati yazilir). */
export function groupNames(v: VState): string[] {
  return listGroups(v.rows.map((r) => ({ value: r.value.trim() })));
}

// --- Kombinasyon secimi (iki boyutlu tablo + sekmeler) ----------------------------------------

/** Secici: satir = 1. varyasyon degeri, grup = 1. varyasyonun grubu, col = 2. varyasyon degeri, tab = 3. varyasyon degeri (null/yok = hepsi). */
export type ComboSel = { row?: string; group?: string; col?: string; tab?: string | null };

/** Secicinin kapsadigi kombinasyon kimlikleri (yalnizca adi dolu degerler). */
export function comboIds(vars: readonly VState[], sel: ComboSel = {}): string[] {
  if (vars.length === 0) return [];
  const [v0, v1, v2] = vars.map(named);
  const out: string[] = [];
  for (const r of v0) {
    if (sel.row !== undefined && r.key !== sel.row) continue;
    if (sel.group !== undefined && groupOf(r.value.trim()) !== sel.group) continue;
    if (!v1) {
      out.push(comboId([r.key]));
      continue;
    }
    for (const c of v1) {
      if (sel.col !== undefined && c.key !== sel.col) continue;
      if (!v2) {
        out.push(comboId([r.key, c.key]));
        continue;
      }
      for (const t of v2) {
        if (sel.tab != null && t.key !== sel.tab) continue;
        out.push(comboId([r.key, c.key, t.key]));
      }
    }
  }
  return out;
}

export function triOf(combos: Readonly<Record<string, ComboState>>, ids: readonly string[]): TriState {
  let on = 0;
  for (const id of ids) if (combos[id]?.off !== true) on++;
  return ids.length > 0 && on === ids.length ? "on" : on === 0 ? "off" : "mixed";
}

/** Kombinasyonlari kapatir/acar; bos kalan kayitlar silinir. Yeni nesne. */
export function setCombosOff(combos: Record<string, ComboState>, ids: readonly string[], off: boolean): Record<string, ComboState> {
  const next = { ...combos };
  for (const id of ids) {
    const cur = next[id] ?? { price: "", cost: "" };
    if (off) {
      next[id] = { ...cur, off: true };
      continue;
    }
    const { off: _o, ...rest } = cur;
    void _o;
    if (!filled(rest.price) && !filled(rest.cost)) delete next[id];
    else next[id] = rest;
  }
  return next;
}

/** Toplu fiyat/maliyet yazar (bos = temizle); bos kalan kayitlar silinir. */
export function setCombosField(
  combos: Record<string, ComboState>,
  ids: readonly string[],
  field: "price" | "cost",
  value: string,
): Record<string, ComboState> {
  const next = { ...combos };
  for (const id of ids) {
    const cur = next[id] ?? { price: "", cost: "" };
    const upd: ComboState = { ...cur, [field]: value };
    if (!filled(upd.price) && !filled(upd.cost) && !upd.off) delete next[id];
    else next[id] = upd;
  }
  return next;
}

/** Kapsamdaki kombinasyonlarin ortak alan degeri; farkliysa mixed. */
export function commonField(combos: Readonly<Record<string, ComboState>>, ids: readonly string[], field: "price" | "cost"): { value: string; mixed: boolean } {
  if (ids.length === 0) return { value: "", mixed: false };
  const first = combos[ids[0]]?.[field] ?? "";
  for (const id of ids) if ((combos[id]?.[field] ?? "") !== first) return { value: "", mixed: true };
  return { value: first, mixed: false };
}

// --- Sayilar ve sinirlar ---------------------------------------------------------------------

export type ComboStats = { total: number; enabled: number; cap: number; limitError: string | null; noneEnabled: boolean };

export function comboStats(form: VarForm): ComboStats {
  const model = formToModel(form);
  // Değeri olmayan bir varyasyon varken henüz kombinasyon yoktur.
  const empty = model.variations.length === 0 || model.variations.some((v) => v.values.length === 0);
  const total = empty ? 0 : productCount(model.variations);
  const enabled = empty ? 0 : enabledCount(model);
  return {
    total,
    enabled,
    cap: modelProductCap(model),
    limitError: modelLimitError(model),
    noneEnabled: total > 0 && enabled === 0,
  };
}

/** Etkin kombinasyonlarin fiyatlari (sent); varyasyon yoksa baz fiyat. */
export function effectivePrices(model: VariationModel, base: BasePrice): number[] {
  if (model.variations.length === 0) return [base.priceCents];
  return listCells(model, base).filter((c) => c.enabled).map((c) => c.priceCents);
}

/** Etkin kombinasyon (kombinasyon cozucusu): tablo yer tutucu/kar icin. */
export function resolverOf(form: VarForm, base: BasePrice) {
  return makeResolver(formToModel(form), base);
}

/** Kipte KULLANILMAYAN ama saklanan fiyat/maliyet girdileri (kip degisince geri gelir, silinmez). */
export function hiddenOverrideCount(form: VarForm): number {
  const k = priceModeIndex(form.mode);
  if (form.mode === "all") return 0;
  let n = 0;
  form.vars.forEach((v, i) => {
    if (i === k) return;
    const rows = named(v);
    n += rows.filter((r) => filled(r.price) || filled(r.cost)).length;
    const present = new Set(groupNames({ ...v, rows }));
    n += Object.entries(v.groups).filter(([g, s]) => present.has(g) && (filled(s.price) || filled(s.cost))).length;
  });
  const idx = rowIndex(form.vars);
  n += Object.entries(form.combos).filter(([id, c]) => (filled(c.price) || filled(c.cost)) && comboKeysOf(form.vars, id, idx)).length;
  return n;
}

export type ValueEffective = { priceCents: number; costCents: number | null; pricePh: string; costPh: string };

/** Degerin "degisken varyasyon" kipindeki etkin fiyati: kendi > grup > baz. pricePh/costPh: bos kutunun kullanacagi deger. */
export function valueEffective(v: VState, row: VRow, base: BasePrice): ValueEffective {
  const g = groupOf(row.value.trim());
  const gs = g ? v.groups[g] : undefined;
  const ownP = posOrNull(centsOf(row.price));
  const grpP = gs ? posOrNull(centsOf(gs.price)) : null;
  const ownC = centsOf(row.cost);
  const grpC = gs ? centsOf(gs.cost) : null;
  const inheritP = grpP ?? base.priceCents;
  const inheritC = grpC ?? base.costCents;
  return {
    priceCents: ownP ?? inheritP,
    costCents: ownC ?? inheritC,
    pricePh: dollars(inheritP),
    costPh: dollars(inheritC),
  };
}

export function groupEffective(v: VState, group: string, base: BasePrice): ValueEffective {
  const gs = v.groups[group];
  const p = gs ? posOrNull(centsOf(gs.price)) : null;
  const c = gs ? centsOf(gs.cost) : null;
  return { priceCents: p ?? base.priceCents, costCents: c ?? base.costCents, pricePh: dollars(base.priceCents), costPh: dollars(base.costCents) };
}

// --- Sablon onizlemesi / sablon eksenleri ----------------------------------------------------

/** Aciklama sablonu onizlemesi icin ilan benzeri veri (kapali kombinasyonlar matriste enabled:false). */
export function templatePreviewData(form: VarForm, base: BasePrice, title: string): TemplateListingData {
  const model = formToModel(form);
  const variations = model.variations.flatMap((v) => v.values.map((x) => ({ propertyName: v.name, value: x.value, isEnabled: true })));
  const priceMatrix: PriceMatrixEntry[] = [];
  if (model.variations.length > 0) {
    for (const c of listCells(model, base)) {
      priceMatrix.push({ keys: c.keys, priceCents: c.priceCents, ...(c.enabled ? {} : { enabled: false as const }) });
    }
  }
  const on = priceMatrix.filter((e) => e.enabled !== false).map((e) => e.priceCents);
  return { title, price: on.length > 0 ? Math.min(...on) : base.priceCents, variations, priceMatrix };
}

/** Sablondaki {sizes}/{colors} kodlari icin: renk = isColor varyasyonu, beden = renk olmayan ilk varyasyon. */
export function templateAxisNames(form: VarForm): { sizePropertyName?: string; colorPropertyName?: string } {
  const color = form.vars.find((v) => v.isColor);
  const size = form.vars.find((v) => !v.isColor);
  return { sizePropertyName: size?.name.trim(), colorPropertyName: color?.name.trim() };
}

/** Medya bolumu: renk varyasyonunun adli degerleri (yoksa bos). */
export function colorValuesOf(form: VarForm): { value: string; shade: Shade }[] {
  const c = form.vars.find((v) => v.isColor);
  return c ? named(c).map((r) => ({ value: r.value.trim(), shade: r.shade })) : [];
}

