// Etsy'deki TASLAK ilanlari silme akisi (port uzerinden; testlenebilir). Kural: yalnizca durumu "draft" olan,
// uygulamanin kendi olusturdugu ilan Etsy'den silinir. Aktif/diger durumdakiler silinmez ve yerel ilan da korunur.

export type EtsyDraftPort = {
  /** Etsy'deki ilan durumu; ilan Etsy'de yoksa (404) null */
  getState(etsyListingId: number): Promise<string | null>;
  remove(etsyListingId: number): Promise<void>;
};

export type DraftCandidate = { listingId: string; etsyListingId: string; title: string };
export type DraftSkip = { candidate: DraftCandidate; reason: string };
export type DraftOutcome = { deleted: DraftCandidate[]; skipped: DraftSkip[] };

function msg(err: unknown): string {
  return err instanceof Error && err.message ? err.message.slice(0, 200) : "bilinmeyen hata";
}

function isNotFound(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { status?: unknown }).status === 404;
}

export async function deleteEtsyDrafts(
  candidates: readonly DraftCandidate[],
  port: EtsyDraftPort,
  writesEnabled: boolean,
): Promise<DraftOutcome> {
  const out: DraftOutcome = { deleted: [], skipped: [] };
  for (const c of candidates) {
    const id = Number(c.etsyListingId);
    if (!Number.isInteger(id) || id <= 0) {
      out.skipped.push({ candidate: c, reason: "Etsy ilan kimliği geçersiz." });
      continue;
    }
    if (!writesEnabled) {
      out.skipped.push({ candidate: c, reason: "Etsy'ye yazma şu an kapalı." });
      continue;
    }
    let state: string | null;
    try {
      state = await port.getState(id);
    } catch (err) {
      out.skipped.push({ candidate: c, reason: `Etsy durumu okunamadı: ${msg(err)}` });
      continue;
    }
    if (state === null) {
      out.deleted.push(c); // Etsy'de zaten yok
      continue;
    }
    if (state !== "draft") {
      out.skipped.push({ candidate: c, reason: `Etsy'de taslak değil (durum: ${state}); Etsy'den silinmedi.` });
      continue;
    }
    try {
      await port.remove(id);
      out.deleted.push(c);
    } catch (err) {
      if (isNotFound(err)) out.deleted.push(c);
      else out.skipped.push({ candidate: c, reason: `Etsy'den silinemedi: ${msg(err)}` });
    }
  }
  return out;
}
