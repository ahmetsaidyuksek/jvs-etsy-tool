"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { EtsyApiError, EtsyNotConnectedError } from "@/lib/etsy";
import { logActivity } from "@/lib/activity/log";
import { isLedgerCategory } from "@/lib/ledger/classify";
import { saveOverride } from "@/lib/ledger/queries";
import { syncLedger } from "@/lib/ledger/sync";
import { serverError, tr } from "@/lib/i18n/server-errors";

export type LedgerActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** "Hesap hareketlerini senkron et": Etsy'den YALNIZCA okur (GET ledger-entries), yerel tabloya yazar. */
export async function syncLedgerAction(): Promise<LedgerActionResult<{ read: number; added: number; done: number; total: number; truncated: boolean }>> {
  await requireSession();
  try {
    const r = await syncLedger({ budgetMs: 45_000 });
    revalidatePath("/satislar", "layout");
    return { ok: true, data: { read: r.entries, added: r.newEntries, done: r.windows, total: r.windowsTotal, truncated: r.truncated } };
  } catch (err) {
    if (err instanceof EtsyNotConnectedError) return { ok: false, error: await serverError(err, "srv.etsyNotConnected") };
    if (err instanceof EtsyApiError) return { ok: false, error: (await tr("ledger.etsyError", { status: err.status, message: err.message })).slice(0, 300) };
    return { ok: false, error: await tr("ledger.syncFailed") };
  }
}

const typeSchema = z.object({ key: z.string().min(1).max(300), category: z.string().max(20) });

/** Bir (tip, referans, aciklama) ucluSunun kategorisini yerelde ezer; "auto" ezmeyi kaldirir. Etsy'ye hicbir sey gonderilmez. */
export async function setLedgerTypeAction(input: z.input<typeof typeSchema>): Promise<LedgerActionResult> {
  await requireSession();
  const parsed = typeSchema.safeParse(input);
  if (!parsed.success || !(parsed.data.category === "auto" || isLedgerCategory(parsed.data.category))) return { ok: false, error: await tr("srv.invalidRequest") };
  try {
    await saveOverride(parsed.data.key, parsed.data.category === "auto" ? null : (parsed.data.category as never));
  } catch {
    return { ok: false, error: await tr("ledger.typeFailed") };
  }
  await logActivity({ action: "settings.ledgerType", entityType: "ledger", label: `Hesap hareketi türü: ${parsed.data.key.slice(0, 80)} → ${parsed.data.category}` });
  revalidatePath("/satislar", "layout");
  return { ok: true, data: undefined };
}
