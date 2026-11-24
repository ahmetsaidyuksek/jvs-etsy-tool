// Tedarikci siparisi Excel'i. Saf (I/O yok): satirlar + baslik metinleri -> xlsx tamponu.
import ExcelJS from "exceljs";
import type { ForecastExportRow } from "./forecast";
import type { SupplierRow } from "./needs";

export type SupplierHeaders = { sheet: string; product: string; supplierCode: string; color: string; size: string; needed: string; inStock: string; toOrder: string };

export async function buildSupplierWorkbook(rows: readonly SupplierRow[], h: SupplierHeaders): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(h.sheet.slice(0, 31));
  ws.columns = [
    { header: h.product, key: "product", width: 38 },
    { header: h.supplierCode, key: "supplierCode", width: 18 },
    { header: h.color, key: "color", width: 20 },
    { header: h.size, key: "size", width: 10 },
    { header: h.needed, key: "needed", width: 10 },
    { header: h.inStock, key: "inStock", width: 10 },
    { header: h.toOrder, key: "toOrder", width: 12 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const r of rows) ws.addRow(r);
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

export type ForecastHeaders = { sheet: string; product: string; supplierCode: string; color: string; size: string; sold: string; perWeek: string; inStock: string; daysOfCover: string; suggested: string };

/** Stok tahmini Excel'i (tedarikci siparisi ile ayni bicim). */
export async function buildForecastWorkbook(rows: readonly ForecastExportRow[], h: ForecastHeaders): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(h.sheet.slice(0, 31));
  ws.columns = [
    { header: h.product, key: "product", width: 38 },
    { header: h.supplierCode, key: "supplierCode", width: 18 },
    { header: h.color, key: "color", width: 20 },
    { header: h.size, key: "size", width: 10 },
    { header: h.sold, key: "sold", width: 12 },
    { header: h.perWeek, key: "perWeek", width: 12 },
    { header: h.inStock, key: "inStock", width: 10 },
    { header: h.daysOfCover, key: "daysOfCover", width: 14 },
    { header: h.suggested, key: "suggested", width: 14 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const r of rows) ws.addRow(r);
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

const csvCell = (v: string | number): string => {
  let s = String(v);
  // Tablo hesaplayicida formul olarak yorumlanmasin (CSV enjeksiyonu)
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Stok tahmini CSV'si (UTF-8 BOM'lu; Excel Turkce karakterleri dogru acar). */
export function buildForecastCsv(rows: readonly ForecastExportRow[], h: ForecastHeaders): string {
  const header = [h.product, h.supplierCode, h.color, h.size, h.sold, h.perWeek, h.inStock, h.daysOfCover, h.suggested];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) lines.push([r.product, r.supplierCode, r.color, r.size, r.sold, r.perWeek, r.inStock, r.daysOfCover, r.suggested].map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
