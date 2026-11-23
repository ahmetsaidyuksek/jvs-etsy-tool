// Tedarikci siparisi Excel'i. Saf (I/O yok): satirlar + baslik metinleri -> xlsx tamponu.
import ExcelJS from "exceljs";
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
