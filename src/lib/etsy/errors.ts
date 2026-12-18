// Etsy hata modeli ve Turkce hata metni. Saf (I/O yok, "server-only" yok); testlenebilir.

/** Etsy'den (ya da yerel kilitten) gelen hata. Mesaj, Etsy'nin dondurdugu hata metnidir. */
export class EtsyApiError extends Error {
  readonly status: number;
  /** Etsy govdesinden cikarilan alan duzeyi mesajlar (varsa). */
  readonly details: string[];
  /** "local": istek hic gonderilmedi (kilit/sahiplik); mesaj zaten Turkce ve nihai. */
  readonly source: "etsy" | "local";
  readonly retryAfterSec?: number;
  constructor(
    status: number,
    message: string,
    opts: { details?: string[]; source?: "etsy" | "local"; retryAfterSec?: number } = {},
  ) {
    super(message);
    this.name = "EtsyApiError";
    this.status = status;
    this.details = opts.details ?? [];
    this.source = opts.source ?? "etsy";
    this.retryAfterSec = opts.retryAfterSec;
  }
}

function asStrings(value: unknown, prefix = "", depth = 0): string[] {
  if (value == null || depth > 3) return [];
  if (typeof value === "string") return value.trim() ? [prefix ? `${prefix}: ${value.trim()}` : value.trim()] : [];
  if (typeof value === "number" || typeof value === "boolean") return [];
  if (Array.isArray(value)) return value.flatMap((v) => asStrings(v, prefix, depth + 1));
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    const field = typeof o.field === "string" ? o.field : typeof o.name === "string" ? o.name : undefined;
    const msg = typeof o.message === "string" ? o.message : typeof o.error === "string" ? o.error : undefined;
    if (msg !== undefined && field !== undefined) return asStrings(msg, field, depth + 1);
    if (msg !== undefined && Object.keys(o).length <= 2) return asStrings(msg, prefix, depth + 1);
    return Object.entries(o).flatMap(([k, v]) => asStrings(v, prefix ? `${prefix}.${k}` : k, depth + 1));
  }
  return [];
}

/**
 * Etsy hata govdesini cozer. Bilinen bicim: {"error": "..."}; olasi alan duzeyi bicimler ({"errors": ...},
 * {"details": ...}). TODO(verify): gercek alan duzeyi bicim test taslagindaki ilk 400'de dogrulanacak;
 * taninmayan govde ham metin olarak (kisaltilmis) gosterilir.
 */
export function parseEtsyErrorBody(text: string, fallback = ""): { message: string; details: string[] } {
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const b = parsed as Record<string, unknown>;
    const main =
      typeof b.error === "string"
        ? b.error
        : typeof b.error_description === "string"
          ? b.error_description
          : typeof b.message === "string"
            ? b.message
            : "";
    const details = [...asStrings(b.errors), ...asStrings(b.details), ...asStrings(b.fields)].filter((d) => d !== main);
    return { message: main || details[0] || text.slice(0, 200) || fallback, details: [...new Set(details)].slice(0, 12) };
  }
  return { message: text.slice(0, 200) || fallback, details: [] };
}

/** HTTP durumuna gore kisa Turkce on ek. */
export function etsyStatusLabel(status: number): string {
  if (status === 400) return "Etsy rejected the request (400)";
  if (status === 401) return "Reconnect Etsy in Settings (401)";
  if (status === 403) return "Etsy denied this action (403)";
  if (status === 404) return "Not found on Etsy (404)";
  if (status === 409) return "Etsy reported a conflict (409). Try again later";
  if (status === 422) return "Etsy could not process the data (422)";
  if (status === 429) return "Etsy rate limit reached (429). Try again later";
  if (status >= 500) return `Temporary Etsy error (${status}). Try again`;
  return `Etsy error (${status})`;
}

/** Kullaniciya gosterilecek tek satirlik Turkce metin (alan duzeyi ayrintilar dahil). */
export function describeEtsyApiError(err: EtsyApiError): string {
  if (err.source === "local") return err.message;
  const base = etsyStatusLabel(err.status);
  const parts = [err.message, ...err.details.filter((d) => d !== err.message)].filter(Boolean);
  return parts.length ? `${base}: ${parts.join(" | ")}` : base;
}
