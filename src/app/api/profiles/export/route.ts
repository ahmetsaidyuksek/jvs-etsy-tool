import { NextResponse } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { rowFromProfile } from "@/lib/profiles/columns";
import { buildProfilesWorkbook } from "@/lib/profiles/export";
import { sharedPrisma } from "@/lib/db";
import { listProfiles } from "@/lib/repositories/profiles";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** GET /api/profiles/export — tüm profiller (şablonla aynı sütunlar) */
export async function GET() {
  await requireOwnerWorkspaceSession();
  try {
    const profiles = await listProfiles(sharedPrisma);
    const buffer = await buildProfilesWorkbook(profiles.map(rowFromProfile));
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="etsy-profiles-${date}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Export failed." }, { status: 500 });
  }
}
