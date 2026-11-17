import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { rowFromListing } from "@/lib/bulk/columns";
import { buildListingsWorkbook } from "@/lib/bulk/export";
import { listListingsFull } from "@/lib/repositories/listings";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function respond(ids: string[] | undefined) {
  try {
    const listings = await listListingsFull({ ids, take: 5000 });
    const buffer = await buildListingsWorkbook(listings.map(rowFromListing));
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="etsy-listings-${date}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Dışa aktarma başarısız oldu." }, { status: 500 });
  }
}

function cleanIds(list: string[]): string[] | undefined {
  const ids = list.map((s) => s.trim()).filter(Boolean).slice(0, 5000);
  return ids.length > 0 ? ids : undefined;
}

/** GET /api/bulk/export?ids=a,b,c  (ids yoksa tüm ilanlar) */
export async function GET(request: Request) {
  await requireSession();
  const idsParam = new URL(request.url).searchParams.get("ids");
  return respond(idsParam ? cleanIds(idsParam.split(",")) : undefined);
}

/** Çok sayıda kimlik için: gövde { ids: string[] } */
export async function POST(request: Request) {
  await requireSession();
  const body: unknown = await request.json().catch(() => null);
  const parsed = z.object({ ids: z.array(z.string().max(64)).max(5000) }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  return respond(cleanIds(parsed.data.ids));
}
