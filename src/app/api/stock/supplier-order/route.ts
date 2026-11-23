import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { buildSupplierWorkbook } from "@/lib/stock/export";
import { supplierRows } from "@/lib/stock/needs";
import { loadNeeds } from "@/lib/stock/queries";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** GET /api/stock/supplier-order — acik siparislerin gerektirdigi bos urunler, tedarikci siparisi (xlsx). Yalnizca okur. */
export async function GET() {
  await requireSession();
  try {
    const [{ t }, { needs }, products] = await Promise.all([getT(), loadNeeds(), prisma.blankProduct.findMany({ select: { id: true, name: true, supplierCode: true } })]);
    const buffer = await buildSupplierWorkbook(supplierRows(needs, products), {
      sheet: t("stock.supplier.sheet"),
      product: t("stock.supplier.product"),
      supplierCode: t("stock.supplier.supplierCode"),
      color: t("stock.supplier.color"),
      size: t("stock.supplier.size"),
      needed: t("stock.supplier.needed"),
      inStock: t("stock.supplier.inStock"),
      toOrder: t("stock.supplier.toOrder"),
    });
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(new Uint8Array(buffer), {
      headers: { "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="supplier-order-${date}.xlsx"`, "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Export failed." }, { status: 500 });
  }
}
