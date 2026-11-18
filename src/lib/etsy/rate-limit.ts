// Surec-genisligi Etsy istek siniri (token bucket). Saf; saat ve uyku enjekte edilebilir (testler).
// Etsy: QPS ve QPD siniri; her yanitta x-remaining-this-second / x-remaining-today, 429'da retry-after basliklari
// (developers.etsy.com/documentation/essentials/rate-limits).

export class DailyLimitError extends Error {
  constructor() {
    super("Etsy günlük istek sınırı doldu (x-remaining-today = 0). Daha sonra tekrar deneyin.");
    this.name = "DailyLimitError";
  }
}

type HeaderReader = { get(name: string): string | null };

export class RateLimiter {
  private qps: number;
  private tokens: number;
  private last: number;
  private pauseUntil = 0;
  private dailyBlockedUntil = 0;
  private readonly now: () => number;
  private readonly sleepFn: (ms: number) => Promise<void>;
  /** x-remaining-today son degeri (bilinmiyorsa null) */
  remainingToday: number | null = null;

  constructor(opts: { qps?: number; now?: () => number; sleep?: (ms: number) => Promise<void> } = {}) {
    this.qps = Math.max(0.1, opts.qps ?? 5);
    this.now = opts.now ?? Date.now;
    this.sleepFn = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.tokens = Math.max(1, this.qps);
    this.last = this.now();
  }

  setQps(qps: number): void {
    this.qps = Math.max(0.1, qps);
  }

  private refill(): void {
    const t = this.now();
    this.tokens = Math.min(Math.max(1, this.qps), this.tokens + ((t - this.last) / 1000) * this.qps);
    this.last = t;
  }

  /** Bir istek hakki alir; gerekirse bekler. Gunluk sinir dolduysa DailyLimitError firlatir. */
  async acquire(): Promise<void> {
    for (;;) {
      const t = this.now();
      if (this.dailyBlockedUntil > t) throw new DailyLimitError();
      if (this.pauseUntil > t) {
        await this.sleepFn(this.pauseUntil - t);
        continue;
      }
      this.refill();
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await this.sleepFn(Math.ceil(((1 - this.tokens) / this.qps) * 1000));
    }
  }

  /** Verilen sure boyunca tum istekleri durdurur (retry-after). */
  pauseFor(ms: number): void {
    this.pauseUntil = Math.max(this.pauseUntil, this.now() + Math.max(0, ms));
  }

  /** Her yanittaki sinir basliklarini isler. */
  noteResponse(headers: HeaderReader): void {
    const sec = headers.get("x-remaining-this-second");
    if (sec !== null && sec.trim() !== "" && Number(sec) <= 0) this.pauseFor(1000);
    const day = headers.get("x-remaining-today");
    if (day !== null && day.trim() !== "" && Number.isFinite(Number(day))) {
      this.remainingToday = Number(day);
      // Kayan 24 saatlik pencere: tam sifirlanma zamani bilinmez; 15 dk sonra yeniden dene.
      this.dailyBlockedUntil = Number(day) <= 0 ? this.now() + 15 * 60_000 : 0;
    }
  }
}

function envQps(): number {
  const n = Number(process.env.ETSY_QPS);
  return Number.isFinite(n) && n > 0 ? n : 5;
}

/** Surec geneli tek ornek (varsayilan 5 QPS; ETSY_QPS ile ayarlanir). */
export const etsyRateLimiter = new RateLimiter({ qps: envQps() });
