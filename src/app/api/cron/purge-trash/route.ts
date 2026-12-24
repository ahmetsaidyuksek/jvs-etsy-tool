import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { purgeOldActivity } from "@/lib/activity/service";
import { purgeExpired } from "@/lib/trash/service";
import { runNightlySyncCheck } from "@/lib/sync-ops/nightly";
import { checkNewOrders, notify, purgeOldNotifications } from "@/lib/notifications/service";
import { platformPrisma } from "@/lib/db";
import { withJobScope } from "@/lib/business-scope";
import { syncSales } from "@/lib/sales/service";

export const maxDuration = 60;

// Gunluk Vercel Cron (vercel.json): suresi dolan "Trash" kayitlarini kalici siler.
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
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  }
  const auth = request.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Stable ordering plus a daily rotating first target prevents one slow
  // connection from starving the same workspaces on every invocation.
  const deadline = Date.now() + 51_000;
  const result = { processed: 0, deferred: 0, failures: 0, purged: 0, activityPurged: 0, notificationsPurged: 0 };
  try {
    const workspaces = await platformPrisma.authWorkspace.findMany({
      orderBy: { id: "asc" },
      select: {
        id: true,
        shops: { where: { archivedAt: null }, select: { id: true }, orderBy: { id: "asc" } },
      },
    });
    const targets = workspaces.flatMap(workspace =>
      [null, ...workspace.shops.map(shop => shop.id)].map(shopId => ({ workspaceId: workspace.id, shopId }))
    );
    const day = Math.floor(Date.now() / 86_400_000);
    const offset = targets.length ? day % targets.length : 0;
    for (const target of [...targets.slice(offset), ...targets.slice(0, offset)]) {
      if (deadline - Date.now() < 4_000) break;
      try {
        await withJobScope(target.workspaceId, target.shopId, async () => {
          // Null targets clean workspace-only records and never connect to Etsy.
          result.purged += await purgeExpired();
          result.activityPurged += await purgeOldActivity();
          result.notificationsPurged += await purgeOldNotifications();
          if (!target.shopId) return;
          const budgetMs = Math.min(12_000, deadline - Date.now() - 8_000);
          if (budgetMs < 1_000) {
            result.deferred++;
            return;
          }
          const check = await runNightlySyncCheck({ budgetMs });
          if ("error" in check) result.failures++;
          else if (check.issues + check.errors > 0) {
            await notify({
              kind: "syncIssues", vars: { issues: check.issues, errors: check.errors },
              href: "/settings#sync", dedupeKey: "syncIssues:" + new Date().toISOString().slice(0, 10),
            });
          }
          if (deadline - Date.now() < 7_000) {
            result.deferred++;
            return;
          }
          await checkNewOrders({ force: true });
          if (deadline - Date.now() < 5_000) {
            result.deferred++;
            return;
          }
          await syncSales();
        });
      } catch {
        result.failures++;
      }
      result.processed++;
    }
    result.deferred += targets.length - result.processed;
    return NextResponse.json({ ok: result.failures === 0, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Cleanup failed." }, { status: 500 });
  }
}
