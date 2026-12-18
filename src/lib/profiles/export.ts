// Profilleri / sablonu .xlsx olarak yazar (server tarafi).
import ExcelJS from "exceljs";
import { parseNumber } from "@/lib/bulk/columns";
import { DIMENSION_UNITS, WEIGHT_UNITS, WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { PROFILE_EXPORT_COLUMNS, type ProfileRow } from "./columns";

const SHEET_NAME = "Profiles";
const NUMERIC_KEYS = new Set<string>(PROFILE_EXPORT_COLUMNS.filter((c) => "numeric" in c && c.numeric).map((c) => c.key));
const TEMPLATE_ROWS = 200;

function newSheet(wb: ExcelJS.Workbook): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  ws.columns = PROFILE_EXPORT_COLUMNS.map((c) => ({ header: c.key, key: c.key, width: c.width }));
  ws.getRow(1).font = { bold: true };
  return ws;
}

export async function buildProfilesWorkbook(rows: ProfileRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = newSheet(wb);
  for (const row of rows) {
    const values: Record<string, string | number> = {};
    for (const c of PROFILE_EXPORT_COLUMNS) {
      const raw = row[c.key];
      if (NUMERIC_KEYS.has(c.key) && raw.trim()) values[c.key] = parseNumber(raw) ?? raw;
      else values[c.key] = raw;
    }
    const added = ws.addRow(values);
    added.getCell("description").alignment = { wrapText: true, vertical: "top" };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Baslik satiri + bos veri satirlari + "Guide" sayfasi + acilir liste dogrulamalari. Ornek veri icermez. */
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
        errorTitle: "Invalid value",
        error: "Choose a value from the list.",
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

  const guide = wb.addWorksheet("Guide");
  guide.columns = [
    { header: "Column", key: "key", width: 26 },
    { header: "Required", key: "required", width: 10 },
    { header: "Description", key: "description", width: 90 },
    { header: "Example", key: "example", width: 36 },
  ];
  guide.getRow(1).font = { bold: true };
  for (const c of PROFILE_EXPORT_COLUMNS) {
    const row = guide.addRow({
      key: c.key,
      required: c.required ? "Yes" : "No",
      description: c.description,
      example: c.example,
    });
    row.getCell("description").alignment = { wrapText: true, vertical: "top" };
  }
  guide.addRow({});
  const note = (key: string, description: string) => {
    const r = guide.addRow({ key, description });
    r.getCell("key").font = { bold: true };
    r.getCell("description").alignment = { wrapText: true, vertical: "top" };
  };
  note(
    "General rules",
    "One profile per row. Existing names are updated. Separate list items with commas. Enter USD amounts with decimal points. Keep the headers in any order.",
  );
  note(
    "Variations",
    "Fill variation_1_* through variation_3_* in order. Enter names and values. Color, tones, prices and costs are optional. Leave all blank for no variations.",
  );
  note(
    "Pricing mode",
    "price_vary_on: none for a fixed price, variation:1 through variation:3 for individual prices, all for combo_prices, auto to infer. With three variations the limit is 400 for all or 2500 otherwise. Two variations allow 400 products.",
  );
  note(
    "Combinations",
    "For combo_prices, combo_costs and disabled_combos join values in order with |. Example: Short Sleeve / M|Black|Tee=26.99. Disabled combinations are unavailable on Etsy.",
  );
  note(
    "Legacy files",
    "Legacy files import size first and color second. New exports use variation columns. Never fill both formats in one file.",
  );

  return Buffer.from(await wb.xlsx.writeBuffer());
}
