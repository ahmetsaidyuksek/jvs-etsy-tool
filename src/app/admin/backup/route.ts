import { NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/admin/guard";
import { isAdminConfigured } from "@/lib/admin/session";
import { backupFileName } from "@/lib/backup/format";
import { collectBackup } from "@/lib/backup/service";

// Yonetici icin tam yedek indirme (duz JSON). Dosya Etsy/Google jetonlarini icerir: yalnizca admin cerezi ile.
export async function GET() {
  if (!isAdminConfigured() || !(await isAdminAuthed())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const now = new Date();
    const body = JSON.stringify(await collectBackup(now));
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${backupFileName(now, "json")}"`,
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return NextResponse.json({ error: "Could not create the backup." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
