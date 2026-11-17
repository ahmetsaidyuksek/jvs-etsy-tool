// Ilanlari sablonla ayni basliklara sahip bir .xlsx dosyasina yazar (server tarafi).
import ExcelJS from "exceljs";
import { COLUMNS, parseNumber, type BulkRow } from "@/lib/bulk/columns";

const NUMERIC_KEYS = new Set(["price", "quantity", "taxonomy_id"]);

export async function buildListingsWorkbook(rows: BulkRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet("Listings", { views: [{ state: "frozen", ySplit: 1, xSplit: 2 }] });
  ws.columns = COLUMNS.map((c) => ({ header: c.key, key: c.key, width: Math.max(12, Math.round(c.width / 7)) }));
  ws.getRow(1).font = { bold: true };

  for (const row of rows) {
    const values: Record<string, string | number> = {};
    for (const c of COLUMNS) {
      const raw = row[c.key];
      if (NUMERIC_KEYS.has(c.key) && raw.trim()) {
        const n = parseNumber(raw);
        values[c.key] = n ?? raw;
      } else {
        values[c.key] = raw;
      }
    }
    const added = ws.addRow(values);
    added.getCell("description").alignment = { wrapText: true, vertical: "top" };
  }
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
