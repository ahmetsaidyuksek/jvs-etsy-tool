// Toplu yukleme kuyrugu: saf durum makinesi (React/DOM yok). Her SKU x profil cifti sirayla yuklenir;
// bir cift hata verirse isaretlenir ve kuyruk sonrakiyle devam eder.

export type PairStatus =
  | "unrendered" // henuz cizilmedi (ya da iptal edildi)
  | "rendering"
  | "render-failed"
  | "ready" // cizildi, yukleme bekliyor
  | "uploading"
  | "done"
  | "failed"; // yukleme/ilan asamasinda hata

export type QueueEntry = {
  key: string;
  status: PairStatus;
  /** Ilana secilen mockup sayisi */
  selectedCount: number;
  /** Secim butceyi asiyor mu */
  over: boolean;
};

export type QueueScope = "all" | "failed";

/** Yuklenecek ciftler (giris sirasiyla). "all": hazir olanlar; "failed": yalnizca yukleme hatasi alanlar. Secimi bos/butce asan atlanir. */
export function selectQueue(entries: readonly QueueEntry[], scope: QueueScope): string[] {
  const want: PairStatus = scope === "all" ? "ready" : "failed";
  return entries.filter((e) => e.status === want && e.selectedCount > 0 && !e.over).map((e) => e.key);
}

/** Kuyruga girmeyecek ama yuklenmesi beklenen (hazir/hatali) ciftler ve nedenleri. */
export function blockedReasons(entries: readonly QueueEntry[]): { key: string; reason: "empty" | "over" }[] {
  const out: { key: string; reason: "empty" | "over" }[] = [];
  for (const e of entries) {
    if (e.status !== "ready" && e.status !== "failed") continue;
    if (e.over) out.push({ key: e.key, reason: "over" });
    else if (e.selectedCount === 0) out.push({ key: e.key, reason: "empty" });
  }
  return out;
}

export type StatusCounts = Record<PairStatus, number>;

export function countStatuses(statuses: readonly PairStatus[]): StatusCounts {
  const c: StatusCounts = { unrendered: 0, rendering: 0, "render-failed": 0, ready: 0, uploading: 0, done: 0, failed: 0 };
  for (const s of statuses) c[s]++;
  return c;
}

/** "Cift 3/12 · dosya 5/8" */
export function progressLabel(pairIndex: number, pairTotal: number, fileDone: number, fileTotal: number): string {
  const base = `Çift ${Math.min(pairIndex, pairTotal)}/${pairTotal}`;
  return fileTotal > 0 ? `${base} · dosya ${fileDone}/${fileTotal}` : base;
}

/** Genel ilerleme yuzdesi (0..100): tamamlanan ciftler + mevcut ciftin dosya orani. */
export function overallPercent(pairIndexZeroBased: number, pairTotal: number, fileDone: number, fileTotal: number): number {
  if (pairTotal <= 0) return 0;
  const frac = fileTotal > 0 ? Math.min(1, fileDone / fileTotal) : 0;
  return Math.min(100, Math.round(((pairIndexZeroBased + frac) / pairTotal) * 100));
}

/** Listeyi `size` boyutlu parcalara boler (otomatik kipte turlar icin). */
export function chunkKeys<T>(list: readonly T[], size: number): T[][] {
  const n = Math.max(1, Math.floor(size));
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

export type PairOutcome = { ok: true } | { ok: false; error: string };

export type QueueResult = {
  done: string[];
  failed: { key: string; error: string }[];
  /** Durdurma nedeniyle hic baslanmayanlar */
  skipped: string[];
};

/**
 * Anahtarlari kesinlikle sirayla isler. Bir cift hata verirse (ya da istisna firlatirsa) o cift "hata" sayilir,
 * kuyruk sonrakiyle devam eder. `signal` iptal edilirse mevcut cift biter, kalanlar atlanir.
 */
export async function runQueue(opts: {
  keys: readonly string[];
  run: (key: string, index: number) => Promise<PairOutcome>;
  signal?: { aborted: boolean };
  onStart?: (key: string, index: number) => void;
  onSettled?: (key: string, outcome: PairOutcome, index: number) => void;
}): Promise<QueueResult> {
  const result: QueueResult = { done: [], failed: [], skipped: [] };
  for (const [i, key] of opts.keys.entries()) {
    if (opts.signal?.aborted) {
      result.skipped.push(key);
      continue;
    }
    opts.onStart?.(key, i);
    let outcome: PairOutcome;
    try {
      outcome = await opts.run(key, i);
    } catch (err) {
      outcome = { ok: false, error: err instanceof Error && err.message ? err.message : "Yükleme başarısız oldu." };
    }
    if (outcome.ok) result.done.push(key);
    else result.failed.push({ key, error: outcome.error });
    opts.onSettled?.(key, outcome, i);
  }
  return result;
}
