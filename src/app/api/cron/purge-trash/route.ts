import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { purgeOldActivity } from "@/lib/activity/service";
import { purgeExpired } from "@/lib/trash/service";
import { runNightlySyncCheck } from "@/lib/sync-ops/nightly";
import { checkNewOrders, notify, purgeOldNotifications } from "@/lib/notifications/service";
import { syncSales } from "@/lib/sales/service";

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
    // Gece senkron kontrolu: planlar yalnizca HESAPLANIR ve kaydedilir (Etsy/Drive'a yazilmaz, hicbir sey uygulanmaz).
    // Temizligi bozmaz (kendi icinde hata yutar); maxDuration'a sigmak icin sure butcesi sinirlidir.
    const syncCheck = await runNightlySyncCheck({ budgetMs: Math.max(5_000, Math.min(25_000, 52_000 - (Date.now() - startedAt))) });
    // Bildirimler: senkron sorunlari, yeni siparisler (yalnizca okuma) ve eski bildirim temizligi. Hatalar yutulur.
    if (!("error" in syncCheck) && syncCheck.issues + syncCheck.errors > 0) {
      await notify({ kind: "syncIssues", vars: { issues: syncCheck.issues, errors: syncCheck.errors }, href: "/settings#senkron", dedupeKey: `syncIssues:${new Date().toISOString().slice(0, 10)}` });
    }
    const orders = await checkNewOrders({ force: true });
    // Satis sayfasi: siparisler (yalnizca okuma; alici bilgisi saklanmaz). Hata gece isini durdurmaz.
    const sales = await syncSales().catch((err: unknown) => ({ error: err instanceof Error ? err.message.slice(0, 200) : "error" }));
    const notificationsPurged = await purgeOldNotifications().catch(() => 0);
    return NextResponse.json({ ok: true, purged, activityPurged, syncCheck, orders, sales, notificationsPurged }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Temizlik başarısız oldu." }, { status: 500 });
  }
}
