import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncSales } from "@/lib/sales/sync";
import { prisma } from "@/lib/db";
import { getEtsy } from "@/lib/etsy";
import { snapshotActiveListings } from "@/lib/performance/snapshots";
import { purgeOldActivity } from "@/lib/activity/service";
import { purgeExpired } from "@/lib/trash/service";
import { runNightlySyncCheck } from "@/lib/sync-ops/nightly";
import { syncLedger } from "@/lib/ledger/sync";
import { syncReviews } from "@/lib/reviews/sync";
import { recordShopStats } from "@/lib/shop-stats/service";

export const maxDuration = 60;

// Gunluk Vercel Cron (vercel.json): suresi dolan "Silinenler" kayitlarini kalici siler.
// Vercel, CRON_SECRET tanimliysa istege `Authorization: Bearer <CRON_SECRET>` ekler. Bu rota ana oturum
// korumasindan muaftir (src/proxy.ts); kimlik dogrulamayi KENDISI yapar. Secret yoksa rota kapali kalir.
// Drive dosyalarina dokunulmaz (Google kendi cop kutusunu 30 gun sonra temizler).
// Sonda "Saglik ve senkron" icin salt okunur senkron kontrolu calisir (src/lib/sync-ops/nightly.ts).

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return NextResponse.json({ error: "CRON_SECRET tanımlı değil." }, { status: 503 });
  }
  const auth = request.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Yetkisiz" }, { status: 401 });
  }
  const startedAt = Date.now();
  try {
    const purged = await purgeExpired();
    // Etkinlik gunlugu (Gunluk) 90 gun saklanir; ayni gunluk cron'da temizlenir.
    const activityPurged = await purgeOldActivity();
    // Satis verisi taze kalsin (salt okunur Etsy GET). Hata temizligi bozmaz; Etsy bagli degilse atlanir.
    let sales: { newReceipts: number } | { error: string } | null = null;
    try {
      // Ilk (365 gunluk) senkron yalnizca Satislar sayfasindaki dugmeyle yapilir; cron sadece artimli calisir.
      const hasReceipts = (await prisma.etsyReceipt.count()) > 0;
      if (hasReceipts) {
        const r = await syncSales();
        sales = { newReceipts: r.newReceipts };
      } else {
        sales = { error: "ilk-senkron-bekleniyor" };
      }
    } catch (err) {
      sales = { error: err instanceof Error ? err.name : "hata" };
    }
    // Ilan performansi: aktif ilanlarin goruntulenme/favori sayaclari yerel tabloya yazilir (salt okunur Etsy GET; sure butceli).
    // Hata temizligi bozmaz; Etsy bagli degilse atlanir.
    let stats: { recorded: number; truncated: boolean } | { error: string } | null = null;
    try {
      if (await prisma.etsyConnection.findUnique({ where: { id: "default" }, select: { id: true } })) {
        const r = await snapshotActiveListings(await getEtsy(), { budgetMs: 10_000 });
        stats = { recorded: r.recorded, truncated: r.truncated };
      }
    } catch (err) {
      stats = { error: err instanceof Error ? err.name : "hata" };
    }
    // Salt okunur Etsy GET isleri (hesap hareketleri, yorumlar, magaza sayaclari): her biri kendi try/catch'inde, sure butceli,
    // Etsy bagli degilse atlanir; yalnizca artimli (ilk tam senkron ilgili sayfalardaki dugmelerle yapilir).
    const etsyConnected = Boolean(await prisma.etsyConnection.findUnique({ where: { id: "default" }, select: { id: true } }));
    let ledger: { newEntries: number; truncated: boolean } | { error: string } | null = null;
    try {
      if (!etsyConnected) ledger = { error: "etsy-bagli-degil" };
      else if ((await prisma.etsyLedgerEntry.count()) === 0) ledger = { error: "ilk-senkron-bekleniyor" };
      else {
        const r = await syncLedger({ budgetMs: 8_000 });
        ledger = { newEntries: r.newEntries, truncated: r.truncated };
      }
    } catch (err) {
      ledger = { error: err instanceof Error ? err.name : "hata" };
    }
    let reviews: { newReviews: number; truncated: boolean } | { error: string } | null = null;
    try {
      if (!etsyConnected) reviews = { error: "etsy-bagli-degil" };
      else {
        const r = await syncReviews({ budgetMs: 6_000 });
        reviews = { newReviews: r.newReviews, truncated: r.truncated };
      }
    } catch (err) {
      reviews = { error: err instanceof Error ? err.name : "hata" };
    }
    let shopStats: { day: string } | { error: string } | null = null;
    try {
      if (!etsyConnected) shopStats = { error: "etsy-bagli-degil" };
      else shopStats = { day: (await recordShopStats()).day };
    } catch (err) {
      shopStats = { error: err instanceof Error ? err.name : "hata" };
    }
    // Gece senkron kontrolu: planlar yalnizca HESAPLANIR ve kaydedilir (Etsy/Drive'a yazilmaz, hicbir sey uygulanmaz).
    // Temizligi bozmaz (kendi icinde hata yutar); maxDuration'a sigmak icin sure butcesi sinirlidir.
    const syncCheck = await runNightlySyncCheck({ budgetMs: Math.max(5_000, Math.min(25_000, 52_000 - (Date.now() - startedAt))) });
    return NextResponse.json({ ok: true, purged, activityPurged, sales, stats, ledger, reviews, shopStats, syncCheck }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Temizlik başarısız oldu." }, { status: 500 });
  }
}
