import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { rowFromProfile } from "@/lib/profiles/columns";
import { buildProfilesWorkbook } from "@/lib/profiles/export";
import { listProfiles } from "@/lib/repositories/profiles";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** GET /api/profiles/export — tüm profiller (şablonla aynı sütunlar) */
export async function GET() {
  await requireSession();
  try {
    const profiles = await listProfiles();
    const buffer = await buildProfilesWorkbook(profiles.map(rowFromProfile));
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="etsy-profiller-${date}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Dışa aktarma başarısız oldu." }, { status: 500 });
  }
}
