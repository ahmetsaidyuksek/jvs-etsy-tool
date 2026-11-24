import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { buildForecastCsv, buildForecastWorkbook, type ForecastHeaders } from "@/lib/stock/export";
import { forecastExportRows, parseForecastWeeks, parseForecastWindow } from "@/lib/stock/forecast";
import { loadForecast } from "@/lib/stock/queries";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** GET /api/stock/forecast?days=30|60|90&weeks=2|4|8&format=xlsx|csv — stok tahmini dosyasi. Yalnizca okur. */
export async function GET(request: Request) {
  await requireSession();
  try {
    const url = new URL(request.url);
    const days = parseForecastWindow(url.searchParams.get("days"));
    const weeks = parseForecastWeeks(url.searchParams.get("weeks"));
    const csv = url.searchParams.get("format") === "csv";
    const [{ t }, data] = await Promise.all([getT(), loadForecast(days, weeks)]);
    const rows = forecastExportRows(data.rows, data.products);
    const headers: ForecastHeaders = {
      sheet: t("forecast.sheet"),
      product: t("forecast.cols.product"),
      supplierCode: t("stock.supplier.supplierCode"),
      color: t("forecast.cols.color"),
      size: t("forecast.cols.size"),
      sold: t("forecast.cols.sold"),
      perWeek: t("forecast.cols.perWeek"),
      inStock: t("forecast.cols.inStock"),
      daysOfCover: t("forecast.cols.cover"),
      suggested: t("forecast.cols.suggested"),
    };
    const date = new Date().toISOString().slice(0, 10);
    const name = `stock-forecast-${days}d-${weeks}w-${date}`;
    if (csv) {
      return new NextResponse(buildForecastCsv(rows, headers), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "no-store" },
      });
    }
    const buffer = await buildForecastWorkbook(rows, headers);
    return new NextResponse(new Uint8Array(buffer), {
      headers: { "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="${name}.xlsx"`, "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Export failed." }, { status: 500 });
  }
}
