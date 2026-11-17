// Profilleri / sablonu .xlsx olarak yazar (server tarafi).
import ExcelJS from "exceljs";
import { parseNumber } from "@/lib/bulk/columns";
import { DIMENSION_UNITS, WEIGHT_UNITS, WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { PROFILE_COLUMNS, type ProfileRow } from "./columns";

const SHEET_NAME = "Profiller";
const NUMERIC_KEYS = new Set<string>(PROFILE_COLUMNS.filter((c) => "numeric" in c && c.numeric).map((c) => c.key));
const TEMPLATE_ROWS = 200;

function newSheet(wb: ExcelJS.Workbook): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  ws.columns = PROFILE_COLUMNS.map((c) => ({ header: c.key, key: c.key, width: c.width }));
  ws.getRow(1).font = { bold: true };
  return ws;
}

export async function buildProfilesWorkbook(rows: ProfileRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = newSheet(wb);
  for (const row of rows) {
    const values: Record<string, string | number> = {};
    for (const c of PROFILE_COLUMNS) {
      const raw = row[c.key];
      if (NUMERIC_KEYS.has(c.key) && raw.trim()) values[c.key] = parseNumber(raw) ?? raw;
      else values[c.key] = raw;
    }
    const added = ws.addRow(values);
    added.getCell("description").alignment = { wrapText: true, vertical: "top" };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Baslik satiri + bos veri satirlari + "Rehber" sayfasi + acilir liste dogrulamalari. Ornek veri icermez. */
export async function buildProfilesTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = newSheet(wb);

  const colLetter = (key: string) => ws.getColumn(key).letter;
  const list = (key: string, formula: string) => {
    const letter = colLetter(key);
    for (let r = 2; r <= TEMPLATE_ROWS + 1; r++) {
      ws.getCell(`${letter}${r}`).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [formula],
        showErrorMessage: true,
        errorTitle: "Geçersiz değer",
        error: "Listeden bir değer seçin.",
      };
    }
  };
  list("who_made", `"${WHO_MADE.join(",")}"`);
  list("when_made", `"${WHEN_MADE.join(",")}"`);
  for (const key of ["is_digital", "is_supply", "should_auto_renew", "is_taxable", "personalization_enabled", "personalization_required"]) {
    list(key, '"TRUE,FALSE"');
  }
  list("item_weight_unit", `"${WEIGHT_UNITS.join(",")}"`);
  list("item_dimensions_unit", `"${DIMENSION_UNITS.join(",")}"`);

  const guide = wb.addWorksheet("Rehber");
  guide.columns = [
    { header: "Sütun", key: "key", width: 26 },
    { header: "Zorunlu", key: "required", width: 10 },
    { header: "Açıklama", key: "description", width: 90 },
    { header: "Örnek", key: "example", width: 36 },
  ];
  guide.getRow(1).font = { bold: true };
  for (const c of PROFILE_COLUMNS) {
    const row = guide.addRow({
      key: c.key,
      required: c.required ? "Evet" : "Hayır",
      description: c.description,
      example: c.example,
    });
    row.getCell("description").alignment = { wrapText: true, vertical: "top" };
  }
  guide.addRow({});
  guide.addRow({
    key: "Genel kurallar",
    description:
      "Her satır bir profildir. Aynı adlı profil güncellenir, yeni ad eklenir. Listeler virgülle ayrılır. Fiyatlar dolar cinsindendir (nokta ondalık ayracı). Başlık satırını değiştirmeyin.",
  });
  guide.getCell(`A${guide.rowCount}`).font = { bold: true };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
