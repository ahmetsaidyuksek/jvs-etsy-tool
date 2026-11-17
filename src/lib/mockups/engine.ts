// Mockup uretim motoru (istemci): dosyalari Drive'dan alir, sinirli eszamanlilikla cizer, ilerleme bildirir, iptal edilebilir.
// Cizici ve dosya alici disaridan verilir (tarayicida render.ts ve drive-read.ts; testlerde sahteleri).
import type { PlanMockup, RenderJob } from "./plan";

export type RenderedImage = {
  key: string;
  designId: string;
  designNumber: number;
  mockupId: string;
  colorValue: string;
  viewLabel: string;
  blob: Blob;
  width: number;
  height: number;
};

export type RenderFn = (args: {
  job: RenderJob;
  mockup: PlanMockup;
  blank: Blob;
  designFiles: ReadonlyMap<string, Blob>;
}) => Promise<{ blob: Blob; width: number; height: number }>;

export type RenderOutcome = {
  images: RenderedImage[];
  failed: { job: RenderJob; error: string }[];
  cancelled: boolean;
};

const errText = (e: unknown): string => (e instanceof Error && e.message ? e.message : "Bilinmeyen hata");

/**
 * Isleri (tasarim, sonra mockup sirasinda) `concurrency` (varsayilan 2) eszamanlilikla cizer.
 * Her Drive dosyasi bir kez indirilir; ihtiyaci olan son is bitince onbellekten dusurulur (bellek icin).
 */
export async function renderPlan(opts: {
  jobs: readonly RenderJob[];
  mockups: ReadonlyMap<string, PlanMockup>;
  fetchBlob: (driveFileId: string, signal: AbortSignal) => Promise<Blob>;
  render: RenderFn;
  signal: AbortSignal;
  concurrency?: number;
  onProgress?: (done: number, total: number) => void;
  onImage?: (img: RenderedImage) => void;
}): Promise<RenderOutcome> {
  const { jobs, signal } = opts;
  const refs = new Map<string, number>();
  const filesOf = (job: RenderJob, mockup: PlanMockup): string[] => [
    ...new Set([mockup.driveFileId, ...job.items.map((i) => i.driveFileId)]),
  ];
  for (const job of jobs) {
    const m = opts.mockups.get(job.mockupId);
    if (!m) continue;
    for (const id of filesOf(job, m)) refs.set(id, (refs.get(id) ?? 0) + 1);
  }

  const cache = new Map<string, Promise<Blob>>();
  const get = (id: string): Promise<Blob> => {
    let p = cache.get(id);
    if (!p) {
      p = opts.fetchBlob(id, signal);
      cache.set(id, p);
      p.catch(() => undefined); // yakalanmamis red uyarisi olmasin; asil hata is icinde ele alinir
    }
    return p;
  };
  const release = (id: string) => {
    const n = (refs.get(id) ?? 1) - 1;
    refs.set(id, n);
    if (n <= 0) cache.delete(id);
  };

  const images: RenderedImage[] = [];
  const failed: { job: RenderJob; error: string }[] = [];
  let done = 0;
  let next = 0;
  let cancelled = false;

  async function runJob(job: RenderJob): Promise<void> {
    const mockup = opts.mockups.get(job.mockupId);
    if (!mockup) {
      failed.push({ job, error: "Boş mockup bulunamadı." });
      done++;
      opts.onProgress?.(done, jobs.length);
      return;
    }
    const ids = filesOf(job, mockup);
    try {
      const blank = await get(mockup.driveFileId);
      const designFiles = new Map<string, Blob>();
      for (const id of ids) if (id !== mockup.driveFileId) designFiles.set(id, await get(id));
      if (signal.aborted) throw new Error("İptal edildi.");
      const out = await opts.render({ job, mockup, blank, designFiles });
      const img: RenderedImage = {
        key: job.key,
        designId: job.designId,
        designNumber: job.designNumber,
        mockupId: job.mockupId,
        colorValue: job.colorValue,
        viewLabel: job.viewLabel,
        ...out,
      };
      images.push(img);
      opts.onImage?.(img);
    } catch (err) {
      if (signal.aborted) cancelled = true;
      else failed.push({ job, error: errText(err) });
    } finally {
      for (const id of ids) release(id);
      done++;
      opts.onProgress?.(done, jobs.length);
    }
  }

  opts.onProgress?.(0, jobs.length);
  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency ?? 2, jobs.length) }, async () => {
      while (next < jobs.length) {
        if (signal.aborted) {
          cancelled = true;
          return;
        }
        await runJob(jobs[next++]);
      }
    }),
  );
  if (signal.aborted) cancelled = true;
  cache.clear();
  // Is sirasina gore (tamamlanma sirasi degil) dondur.
  const order = new Map(jobs.map((j, i) => [j.key, i]));
  images.sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));
  return { images, failed, cancelled };
}

// --- Yukleme ---------------------------------------------------------------------------------

export type UploadTarget = { rowId: string; key: string; fileName: string; uploadUrl: string; selected: boolean };

/**
 * Hazirlanan dosyalari sinirli eszamanlilikla Drive'a yukler ve her birini sunucuda dogrulatir.
 * Basarisiz olan yuklemeler `failed` listesine girer (digerleri devam eder).
 */
export async function runUploads(opts: {
  targets: readonly UploadTarget[];
  blobFor: (key: string) => Blob | undefined;
  put: (uploadUrl: string, blob: Blob) => Promise<{ id: string }>;
  complete: (rowId: string, driveFileId: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  fail: (rowId: string) => Promise<void>;
  signal?: AbortSignal;
  concurrency?: number;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ failed: { target: UploadTarget; error: string }[] }> {
  const failed: { target: UploadTarget; error: string }[] = [];
  let next = 0;
  let done = 0;
  opts.onProgress?.(0, opts.targets.length);
  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency ?? 3, opts.targets.length) }, async () => {
      while (next < opts.targets.length) {
        const t = opts.targets[next++];
        try {
          if (opts.signal?.aborted) throw new Error("İptal edildi.");
          const blob = opts.blobFor(t.key);
          if (!blob) throw new Error("Görsel belleğte yok.");
          const { id } = await opts.put(t.uploadUrl, blob);
          const res = await opts.complete(t.rowId, id);
          if (!res.ok) throw new Error(res.error);
        } catch (err) {
          failed.push({ target: t, error: errText(err) });
          await opts.fail(t.rowId).catch(() => undefined);
        } finally {
          done++;
          opts.onProgress?.(done, opts.targets.length);
        }
      }
    }),
  );
  return { failed };
}
