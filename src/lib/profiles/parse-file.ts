// .xlsx / .csv -> ProfileRow listesi. Yalnizca server tarafinda kullanilir
// (exceljs ve papaparse client paketine girmemeli). Ayristirma yardimcilari bulk ile ortaktir.
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { cellToString, detectDelimiter, normalizeHeader } from "@/lib/bulk/parse-file";
import {
  LEGACY_OPTIONAL_KEYS,
  PROFILE_COLUMN_KEYS,
  PROFILE_REQUIRED_KEYS,
  emptyProfileRow,
  isProfileRowEmpty,
  type ProfileColumnKey,
  type ProfileRow,
} from "./columns";

export const MAX_PROFILE_IMPORT_ROWS = 200;
const SHEET_NAME = "Profiller";

export type ProfileParseResult =
  | { ok: true; rows: ProfileRow[]; warnings: string[] }
  | { ok: false; error: string };

function buildRows(headers: string[], records: string[][]): ProfileParseResult {
  const indexByKey = new Map<ProfileColumnKey, number>();
  const unknown: string[] = [];
  headers.forEach((h, i) => {
    if (!h) return;
    if ((PROFILE_COLUMN_KEYS as string[]).includes(h)) {
      if (!indexByKey.has(h as ProfileColumnKey)) indexByKey.set(h as ProfileColumnKey, i);
    } else {
      unknown.push(h);
    }
  });

  const missing = PROFILE_REQUIRED_KEYS.filter((k) => !indexByKey.has(k));
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Zorunlu sütunlar bulunamadı: ${missing.join(", ")}. Başlık satırı şablondakiyle aynı olmalı.`,
    };
  }

  const rows: ProfileRow[] = [];
  for (const rec of records) {
    const row = emptyProfileRow();
    for (const [key, idx] of indexByKey) row[key] = (rec[idx] ?? "").trim() === "" ? "" : String(rec[idx]);
    if (!isProfileRowEmpty(row)) {
      const absent = LEGACY_OPTIONAL_KEYS.filter((k) => !indexByKey.has(k));
      if (absent.length > 0) row.absent = absent;
      rows.push(row);
    }
  }
  if (rows.length > MAX_PROFILE_IMPORT_ROWS) {
    return { ok: false, error: `Dosyada en fazla ${MAX_PROFILE_IMPORT_ROWS} profil olabilir (${rows.length} bulundu).` };
  }
  const warnings: string[] = [];
  if (unknown.length > 0) warnings.push(`Tanınmayan sütunlar yok sayıldı: ${unknown.join(", ")}`);
  if (rows.length === 0) warnings.push("Dosyada veri satırı bulunamadı.");
  return { ok: true, rows, warnings };
}

export async function parseProfilesXlsx(buffer: Buffer | ArrayBuffer): Promise<ProfileParseResult> {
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

export function parseProfilesCsv(input: Buffer | string): ProfileParseResult {
  let text = typeof input === "string" ? input : new TextDecoder("utf-8").decode(input);
  text = text.replace(/^﻿/, "");
  const parsed = Papa.parse<string[]>(text, { delimiter: detectDelimiter(text), skipEmptyLines: "greedy" });
  const data = parsed.data;
  if (data.length === 0) return { ok: false, error: "CSV dosyası boş." };
  return buildRows(data[0].map(normalizeHeader), data.slice(1));
}

export async function parseProfilesBuffer(fileName: string, buffer: Buffer): Promise<ProfileParseResult> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsx")) return parseProfilesXlsx(buffer);
  if (lower.endsWith(".csv")) return parseProfilesCsv(buffer);
  return { ok: false, error: "Yalnızca .xlsx veya .csv dosyaları desteklenir." };
}
