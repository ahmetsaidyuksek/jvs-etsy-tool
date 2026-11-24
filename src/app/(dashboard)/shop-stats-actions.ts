"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { EtsyNotConnectedError } from "@/lib/etsy";
import { recordShopStats } from "@/lib/shop-stats/service";
import { serverError, tr } from "@/lib/i18n/server-errors";

/** "Şimdi kaydet": Etsy'den YALNIZCA okur (GET shop), bugunun sayac kaydini yerelde yazar. */
export async function recordShopStatsAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireSession();
  try {
    await recordShopStats();
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    if (err instanceof EtsyNotConnectedError) return { ok: false, error: await serverError(err, "srv.etsyNotConnected") };
    return { ok: false, error: await tr("shopStats.failed") };
  }
}
