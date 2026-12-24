import { NextResponse } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { buildProfilesTemplate } from "@/lib/profiles/export";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** GET /api/profiles/template — boş şablon + Rehber sayfası */
export async function GET() {
  await requireOwnerWorkspaceSession();
  try {
    const buffer = await buildProfilesTemplate();
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": 'attachment; filename="profile-template.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Could not create the template." }, { status: 500 });
  }
}
