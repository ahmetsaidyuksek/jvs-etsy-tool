// .xlsx / .csv dosyasini BulkRow listesine cevirir. Yalnizca server tarafinda kullanilir
// (exceljs ve papaparse client paketine girmemeli).
import ExcelJS from "exceljs";
import Papa from "papaparse";
import {
  COLUMN_BY_KEY,
  COLUMN_KEYS,
  REQUIRED_KEYS,
  emptyRow,
  isRowEmpty,
  type BulkRow,
  type ColumnKey,
} from "@/lib/bulk/columns";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;
const SHEET_NAME = "Listings";

export type ParseResult =
  | { ok: true; rows: BulkRow[]; warnings: string[] }
  | { ok: false; error: string };

/** "Variation 1 Name", " SKU ", "variation-1-name" -> "variation_1_name" */
export function normalizeHeader(h: unknown): string {
  return String(h ?? "")
    .replace(/^﻿/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, "_");
}

/** exceljs hucre degerlerini (zengin metin, hiperlink, formul, tarih...) duz metne cevirir. */
export function cellToString(value: ExcelJS.CellValue | undefined): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const v = value as unknown as Record<string, unknown>;
    if (Array.isArray(v.richText)) {
      return (v.richText as { text?: string }[]).map((p) => p.text ?? "").join("");
    }
    if ("result" in v && v.result != null) return cellToString(v.result as ExcelJS.CellValue);
    if (typeof v.text === "string") return v.text; // hiperlink
    if (v.text && typeof v.text === "object") return cellToString(v.text as ExcelJS.CellValue);
    if (typeof v.hyperlink === "string") return v.hyperlink;
    if ("error" in v) return "";
  }
  return "";
}

function buildRows(
  headers: string[],
  records: string[][],
): ParseResult {
  const indexByKey = new Map<ColumnKey, number>();
  const unknown: string[] = [];
  headers.forEach((h, i) => {
    if (!h) return;
    if ((COLUMN_KEYS as string[]).includes(h)) {
      if (!indexByKey.has(h as ColumnKey)) indexByKey.set(h as ColumnKey, i);
    } else {
      unknown.push(h);
    }
  });

  const missing = REQUIRED_KEYS.filter((k) => !indexByKey.has(k));
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Zorunlu sütunlar bulunamadı: ${missing.join(", ")}. Başlık satırı şablondakiyle aynı olmalı.`,
    };
  }

  const rows: BulkRow[] = [];
  for (const rec of records) {
    const row = emptyRow();
    for (const [key, idx] of indexByKey) row[key] = (rec[idx] ?? "").trim() === "" ? "" : String(rec[idx]);
    if (!isRowEmpty(row)) rows.push(row);
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return { ok: false, error: `Dosyada en fazla ${MAX_IMPORT_ROWS} satır olabilir (${rows.length} bulundu).` };
  }

  const warnings: string[] = [];
  if (unknown.length > 0) warnings.push(`Tanınmayan sütunlar yok sayıldı: ${unknown.join(", ")}`);
  if (rows.length === 0) warnings.push("Dosyada veri satırı bulunamadı.");
  return { ok: true, rows, warnings };
}

export async function parseXlsx(buffer: Buffer | ArrayBuffer): Promise<ParseResult> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as ArrayBuffer);
  } catch {
    return { ok: false, error: "Excel dosyası okunamadı. Dosyanın geçerli bir .xlsx olduğundan emin olun." };
  }
  const sheet =
    wb.worksheets.find((s) => s.name.trim().toLowerCase() === SHEET_NAME.toLowerCase()) ?? wb.worksheets[0];
  if (!sheet) return { ok: false, error: "Excel dosyasında sayfa bulunamadı." };

  const columnCount = sheet.columnCount;
  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  for (let c = 1; c <= columnCount; c++) headers.push(normalizeHeader(cellToString(headerRow.getCell(c).value)));

  const records: string[][] = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const rec: string[] = [];
    for (let c = 1; c <= columnCount; c++) rec.push(cellToString(row.getCell(c).value));
    records.push(rec);
  }
  return buildRows(headers, records);
}

/** Baslik satirindaki (tirnak disi) ayiraclari sayarak "," ve ";" arasinda secim yapar. */
export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  let inQuotes = false;
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ",") commas++;
      else if (ch === ";") semis++;
      else if (ch === "\t") tabs++;
    }
  }
  if (tabs > commas && tabs > semis) return "\t";
  return semis > commas ? ";" : ",";
}

export function parseCsv(input: Buffer | string): ParseResult {
  let text = typeof input === "string" ? input : new TextDecoder("utf-8").decode(input);
  text = text.replace(/^﻿/, "");
  const parsed = Papa.parse<string[]>(text, { delimiter: detectDelimiter(text), skipEmptyLines: "greedy" });
  const data = parsed.data;
  if (data.length === 0) return { ok: false, error: "CSV dosyası boş." };
  const headers = data[0].map(normalizeHeader);
  return buildRows(headers, data.slice(1));
}

export async function parseImportBuffer(fileName: string, buffer: Buffer): Promise<ParseResult> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsx")) return parseXlsx(buffer);
  if (lower.endsWith(".csv")) return parseCsv(buffer);
  return { ok: false, error: "Yalnızca .xlsx veya .csv dosyaları desteklenir." };
}

export { COLUMN_BY_KEY };
