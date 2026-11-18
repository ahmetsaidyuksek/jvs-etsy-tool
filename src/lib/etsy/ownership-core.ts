// Etsy'ye yazma sahipligi kurallarinin SAF (veritabanisiz) cekirdegi. "server-only" icermez; testlenebilir.
//
// Kural: Magazadan iceri aktarilan ilan/bolumler Etsy'ye karsi kalici olarak salt okunurdur. Etsy'de
// yalnizca uygulamanin kendi olusturdugu ilan/bolumler degistirilebilir; magaza duzeyinde OLUSTURMA
// (POST /shops/{shop}/listings, POST /shops/{shop}/sections) serbesttir.

export const IMPORTED_LISTING_MESSAGE =
  "Bu ilan mağazanızdan içe aktarıldı; uygulama Etsy'de bu ilanı değiştiremez/silemez.";
export const IMPORTED_SECTION_MESSAGE =
  "Bu bölüm mağazanızdan içe aktarıldı; uygulama Etsy'de bu bölümü değiştiremez/silemez.";
export const UNKNOWN_WRITE_MESSAGE = "Bu Etsy yazma isteğine izin verilmiyor (hedef doğrulanamadı).";

/** Uygulamanin sahibi olmadigi bir Etsy ilan/bolumune yazma girisimi. */
export class EtsyOwnershipError extends Error {
  constructor(message: string = IMPORTED_LISTING_MESSAGE) {
    super(message);
    this.name = "EtsyOwnershipError";
  }
}

export type EtsyWriteTarget =
  | { kind: "listing"; id: string }
  | { kind: "section"; id: string }
  | { kind: "create" }
  | { kind: "unknown" };

/**
 * Yazma isteginin (GET disi) hedefini yoldan cozer. Taninmayan her sey "unknown" doner ve reddedilir (fail closed).
 * Taninanlar:
 *   /listings/{id}[/...]                  /shops/{shop}/listings/{id}[/...]
 *   /shops/{shop}/sections/{id}[/...]     POST /shops/{shop}/listings | /shops/{shop}/sections (olusturma)
 */
export function classifyEtsyWritePath(method: string, rawPath: string): EtsyWriteTarget {
  const path = rawPath.split(/[?#]/, 1)[0];
  let segments: string[];
  try {
    segments = path
      .split("/")
      .filter((s) => s !== "")
      .map((s) => decodeURIComponent(s).trim().toLowerCase());
  } catch {
    return { kind: "unknown" };
  }
  if (segments.some((s) => s === "." || s === ".." || s.includes("/") || s.includes("\\"))) return { kind: "unknown" };
  const isId = (s: string | undefined): s is string => s !== undefined && /^[1-9][0-9]{0,18}$/.test(s);

  if (segments[0] === "listings" && isId(segments[1])) return { kind: "listing", id: segments[1] };
  if (segments[0] === "shops" && segments[1]) {
    const area = segments[2];
    if (area === "listings" || area === "sections") {
      const kind = area === "listings" ? "listing" : "section";
      if (segments.length === 3) {
        return method.toUpperCase() === "POST" ? { kind: "create" } : { kind: "unknown" };
      }
      if (isId(segments[3])) return { kind, id: segments[3] };
    }
  }
  return { kind: "unknown" };
}

function hasActiveState(value: unknown): boolean {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return String((value as Record<string, unknown>).state ?? "").toLowerCase() === "active";
  }
  return false;
}

/** Istegin govdesi/parametreleri ilani "active" yapmaya calisiyor mu. */
export function requestsActiveState(opts: {
  query?: Record<string, string | number | undefined>;
  json?: unknown;
  urlencoded?: URLSearchParams;
  form?: FormData;
}): boolean {
  if (hasActiveState(opts.query) || hasActiveState(opts.json)) return true;
  if (opts.urlencoded?.get("state")?.toLowerCase() === "active") return true;
  const f = opts.form?.get("state");
  return typeof f === "string" && f.toLowerCase() === "active";
}
