import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { platformPrisma } from "@/lib/db";
import { withJobScope } from "@/lib/business-scope";
import { OWNER_WORKSPACE_ID } from "@/lib/workspace";
import { runDriveBackup } from "@/lib/backup/service";

export const maxDuration = 60;

// Weekly encrypted seller snapshot for each connected workspace.
// purge-trash ile ayni CRON_SECRET (Authorization: Bearer) dogrulamasi; ana oturumdan muaftir (src/proxy.ts).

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
  const headers = { "Cache-Control": "no-store" };
  const result = { completed: 0, skipped: 0, failed: 0, deferred: 0 };
  const deadline = Date.now() + 52_000;
  try {
    const targets = await platformPrisma.googleConnection.findMany({
      select: { id: true, workspaceId: true }, orderBy: { id: "asc" },
    });
    const week = Math.floor(Date.now() / (7 * 86_400_000));
    const offset = targets.length ? week % targets.length : 0;
    for (const target of [...targets.slice(offset), ...targets.slice(0, offset)]) {
      if (Date.now() >= deadline) break;
      try {
        const expected = target.workspaceId === OWNER_WORKSPACE_ID ? "default" : "workspace:" + target.workspaceId;
        if (target.id !== expected) throw new Error("Drive workspace mismatch");
        const backup = await withJobScope(target.workspaceId, null, runDriveBackup);
        if (backup.ok) result.completed++;
        else if (backup.reason === "not-connected") result.skipped++;
        else result.failed++;
      } catch {
        result.failed++;
      }
    }
    result.deferred = targets.length - result.completed - result.failed - result.skipped;
  } catch {
    result.failed++;
  }
  const ok = result.failed === 0 && result.deferred === 0;
  return NextResponse.json({ ok, ...result }, { headers, status: ok ? 200 : 500 });
}
