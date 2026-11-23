"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { EtsyApiError, EtsyNotConnectedError } from "@/lib/etsy";
import { syncSales } from "@/lib/sales/sync";
import { applyPrintedStock } from "@/lib/stock/service";
import { serverError, tr } from "@/lib/i18n/server-errors";

export type SalesActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** "Satışları senkron et": Etsy'den YALNIZCA okur (GET receipts), yerel tablolara yazar. */
export async function syncSalesAction(): Promise<SalesActionResult<{ receipts: number; newReceipts: number }>> {
  await requireSession();
  try {
    const r = await syncSales();
    revalidatePath("/satislar");
    revalidatePath("/");
    return { ok: true, data: { receipts: r.receipts, newReceipts: r.newReceipts } };
  } catch (err) {
    if (err instanceof EtsyNotConnectedError) return { ok: false, error: await serverError(err, "srv.etsyNotConnected") };
    if (err instanceof EtsyApiError) return { ok: false, error: (await tr("sales.errors.etsy", { status: err.status, message: err.message })).slice(0, 300) };
    return { ok: false, error: (await tr("sales.errors.syncFailed")) };
  }
}

const printedSchema = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(500), printed: z.boolean() });

/**
 * Yerel "Basıldı" işareti. Etsy'ye hiçbir şey gönderilmez.
 * İşaretleme eşleşen bos ürün stoğundan adet düşer; kaldırma geri ekler (idempotent). `unmatched`: stoğa eşlenemeyen kalem sayısı.
 */
export async function setPrintedAction(input: z.input<typeof printedSchema>): Promise<SalesActionResult<{ unmatched: number }>> {
  await requireSession();
  const parsed = printedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidRequest")) };
  await prisma.etsyTransaction.updateMany({
    where: { transactionId: { in: parsed.data.ids } },
    data: { printed: parsed.data.printed, printedAt: parsed.data.printed ? new Date() : null },
  });
  let unmatched = 0;
  try {
    unmatched = (await applyPrintedStock(parsed.data.ids, parsed.data.printed)).unmatched;
  } catch {
    return { ok: false, error: (await tr("sales.errors.stockFailed")) };
  }
  revalidatePath("/satislar", "layout");
  revalidatePath("/");
  return { ok: true, data: { unmatched } };
}
