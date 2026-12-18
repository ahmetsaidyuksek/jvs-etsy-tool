import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runDriveBackup } from "@/lib/backup/service";

export const maxDuration = 60;

// Haftalik Vercel Cron (vercel.json): veritabanini gzip + AES-256-GCM ile Drive "Backups" klasorune yedekler.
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
  const r = await runDriveBackup("cron");
  const headers = { "Cache-Control": "no-store" };
  if (r.ok) return NextResponse.json({ ok: true, file: r.fileName, bytes: r.bytes, rows: r.rows, trashed: r.trashed }, { headers });
  // Drive bagli degil / gizli anahtar yok: cron cokmesin, 200 + mesaj. Gercek hata: 500.
  if (r.reason !== "error") return NextResponse.json({ ok: false, skipped: true, message: r.message }, { headers });
  return NextResponse.json({ ok: false, error: r.message }, { status: 500, headers });
}
