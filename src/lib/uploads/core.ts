import { DriveError } from "@/lib/drive";
import { SectionError } from "@/lib/sections/service";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof UploadError || err instanceof SectionError || err instanceof DriveError) return err.message;
  return fallback;
}

/** Sinirli es zamanlilikla calistirir; sirayi korur. */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}
