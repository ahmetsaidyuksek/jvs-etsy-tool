"use client";

// Ilanlar sayfasinin paylasilan secimi: liste ve tablo gorunumu ayni kumeyi kullanir.
// Modul duzeyinde durur (gorunum degisince bilesenler yeniden kurulsa da korunur) ve sessionStorage'a yazilir.
import { storageKeyForView } from "@/lib/browser-scope";
import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "listings-selection-v1";

type Persisted = { scope: string; ids: string[] };

const EMPTY: ReadonlySet<string> = new Set();

let selected: ReadonlySet<string> = EMPTY;
let scope = "";
let dirtyCount = 0;
let loadedKey = "";
const listeners = new Set<() => void>();

function load() {
  if (typeof window === "undefined") return;
  const key = storageKeyForView(STORAGE_KEY);
  if (loadedKey === key) return;
  loadedKey = key;
  selected = EMPTY;
  scope = "";
  dirtyCount = 0;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Persisted;
    if (parsed && typeof parsed.scope === "string" && Array.isArray(parsed.ids)) {
      scope = parsed.scope;
      selected = new Set(parsed.ids.filter((x): x is string => typeof x === "string"));
    }
  } catch {
    // sessionStorage kullanilamiyor; bos secim
  }
}

function persist() {
  try {
    window.sessionStorage.setItem(storageKeyForView(STORAGE_KEY), JSON.stringify({ scope, ids: [...selected] } satisfies Persisted));
  } catch {
    // yok say
  }
}

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  load();
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot(): ReadonlySet<string> {
  load();
  return selected;
}

function getServerSnapshot(): ReadonlySet<string> {
  return EMPTY;
}

export type SelectionUpdate = ReadonlySet<string> | ((prev: ReadonlySet<string>) => ReadonlySet<string>);

export function setSelection(update: SelectionUpdate) {
  load();
  const next = typeof update === "function" ? update(selected) : update;
  if (next === selected) return;
  selected = next;
  persist();
  emit();
}

export function clearSelection() {
  if (selected.size > 0) setSelection(EMPTY);
}

/** Filtre kapsami degisince secim sifirlanir (baska bir filtreden kalan secim yanlis satirlara islem yapmasin). */
export function syncSelectionScope(nextScope: string) {
  load();
  if (nextScope === scope) return;
  scope = nextScope;
  selected = EMPTY;
  persist();
  emit();
}

/** [secim, ayarla]: useState'e benzer; ayarla fonksiyon da kabul eder. */
export function useListingSelection(): [ReadonlySet<string>, (update: SelectionUpdate) => void] {
  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const set = useCallback((update: SelectionUpdate) => setSelection(update), []);
  return [value, set];
}

// --- Kaydedilmemis tablo degisiklikleri (filtre/gorunum degisirken uyari icin) ---

export function setUnsavedCount(n: number) {
  dirtyCount = n;
}

export function getUnsavedCount(): number {
  return dirtyCount;
}
