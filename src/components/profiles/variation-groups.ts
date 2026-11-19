// Değer grupları: arayüzde "Grup → değerler" ağacı, veride düz liste ("Short Sleeve / S").
// Etsy'ye gidecek değer her zaman düz listedeki sırayla "Grup / Değer" metnidir. Saf fonksiyonlar (test edilebilir).

import { GROUP_SEP } from "@/lib/variations/types";
export { GROUP_SEP };

export type RowLike = { key: string; value: string };
export type ValueGroup<R extends RowLike> = { group: string | null; rows: R[] };

/** "Short Sleeve / S" -> { group: "Short Sleeve", label: "S" }; ayraç yoksa grup null. */
export function splitValue(value: string): { group: string | null; label: string } {
  const i = value.indexOf(GROUP_SEP);
  if (i <= 0) return { group: null, label: value.trim() };
  return { group: value.slice(0, i).trim() || null, label: value.slice(i + GROUP_SEP.length).trim() };
}

export function composeValue(group: string | null, label: string): string {
  const l = label.trim();
  return group && group.trim() ? `${group.trim()}${GROUP_SEP}${l}` : l;
}

/** Düz listeyi ilk görünme sırasına göre gruplar (grupsuz değerler group: null kovasında). */
export function groupValues<R extends RowLike>(rows: readonly R[]): ValueGroup<R>[] {
  const out: ValueGroup<R>[] = [];
  const index = new Map<string, number>();
  for (const r of rows) {
    const g = splitValue(r.value).group;
    const id = g === null ? "\u0000" : g.toLowerCase();
    let i = index.get(id);
    if (i === undefined) {
      i = out.length;
      index.set(id, i);
      out.push({ group: g, rows: [] });
    }
    out[i].rows.push(r);
  }
  return out;
}

export function flattenGroups<R extends RowLike>(groups: readonly ValueGroup<R>[]): R[] {
  return groups.flatMap((g) => g.rows);
}

const sameGroup = (a: string | null, b: string | null) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();

/** Grubun adını değiştirir (değerlerin değerleri de güncellenir; anahtarlar korunur). */
export function renameGroup<R extends RowLike>(rows: readonly R[], from: string | null, to: string): R[] {
  return rows.map((r) => {
    const s = splitValue(r.value);
    return sameGroup(s.group, from) ? { ...r, value: composeValue(to, s.label) } : r;
  });
}

/** Grubu listede yukarı/aşağı taşır. */
export function moveGroup<R extends RowLike>(rows: readonly R[], from: number, to: number): R[] {
  const groups = groupValues(rows);
  if (to < 0 || to >= groups.length || from === to) return [...rows];
  const [g] = groups.splice(from, 1);
  groups.splice(to, 0, g);
  return flattenGroups(groups);
}

/** Grup içindeki değeri taşır. */
export function moveWithinGroup<R extends RowLike>(rows: readonly R[], group: string | null, from: number, to: number): R[] {
  const groups = groupValues(rows);
  const g = groups.find((x) => sameGroup(x.group, group));
  if (!g || to < 0 || to >= g.rows.length || from === to) return [...rows];
  const [r] = g.rows.splice(from, 1);
  g.rows.splice(to, 0, r);
  return flattenGroups(groups);
}

/** Değerleri grubun SONUNA ekler (grup yoksa listenin sonunda yeni grup olur). Aynı grupta aynı ad atlanır. */
export function addToGroup<R extends RowLike>(
  rows: readonly R[],
  group: string | null,
  labels: readonly string[],
  make: (value: string) => R,
): { rows: R[]; added: number; skipped: string[] } {
  const groups = groupValues(rows);
  let g = groups.find((x) => sameGroup(x.group, group));
  if (!g) {
    g = { group: group && group.trim() ? group.trim() : null, rows: [] };
    groups.push(g);
  }
  const taken = new Set(g.rows.map((r) => splitValue(r.value).label.toLowerCase()));
  const skipped: string[] = [];
  let added = 0;
  for (const raw of labels) {
    const label = raw.trim();
    if (!label) continue;
    if (taken.has(label.toLowerCase())) {
      skipped.push(label);
      continue;
    }
    taken.add(label.toLowerCase());
    g.rows.push(make(composeValue(g.group, label)));
    added++;
  }
  return { rows: flattenGroups(groups), added, skipped };
}

/** Grubu (değerleriyle) siler; silinen anahtarları da döner. */
export function removeGroup<R extends RowLike>(rows: readonly R[], group: string | null): { rows: R[]; removedKeys: string[] } {
  const removedKeys: string[] = [];
  const kept = rows.filter((r) => {
    const hit = sameGroup(splitValue(r.value).group, group);
    if (hit) removedKeys.push(r.key);
    return !hit;
  });
  return { rows: kept, removedKeys };
}

/** Grubun içindeki bir değerin kısa adını değiştirir. */
export function relabelValue<R extends RowLike>(rows: readonly R[], key: string, label: string): R[] {
  return rows.map((r) => (r.key === key ? { ...r, value: composeValue(splitValue(r.value).group, label) } : r));
}
