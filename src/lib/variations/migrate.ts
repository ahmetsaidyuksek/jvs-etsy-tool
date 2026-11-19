// ListingProfile -> variationsJson kopyalama cekirdegi (scripts/migrate-variations.ts bunu cagirir; testler dogrudan kullanir).
// Eski sutunlara DOKUNMAZ; yalnizca variationsJson yazar. Yazmadan once eski cozumle genel modelin AYNI sonucu verdigi dogrulanir.
// "server-only" yok; @libsql/client'in yalnizca yapisal tipi kullanilir.
import { legacyToModel, rowToLegacy, type VariationRow } from "./legacy";
import { serializeVariationModel } from "./model";
import { compareLegacyAndModel } from "./verify";

type Rows = { rows: Record<string, unknown>[] };
export type SqlClient = {
  execute(q: string | { sql: string; args: unknown[] }): Promise<Rows>;
};

export type MigrateReport = {
  written: { name: string; variations: number; combos: number; overrides: number; mode: string | null }[];
  skipped: string[];
  mismatched: { name: string; issues: string[] }[];
};

export async function migrateProfileVariations(client: SqlClient, opts: { dry?: boolean; force?: boolean } = {}): Promise<MigrateReport> {
  const res = await client.execute(
    'SELECT id, name, price, baseCostCents, variationsJson, sizeName, sizeOptions, colorName, colorOptions, cellOverrides, priceVaryOn, sizeGroupPrices FROM "ListingProfile"',
  );
  const report: MigrateReport = { written: [], skipped: [], mismatched: [] };
  for (const r of res.rows) {
    const name = String(r.name);
    const row: VariationRow = {
      variationsJson: (r.variationsJson as string | null) ?? null,
      sizeName: String(r.sizeName),
      sizeOptions: String(r.sizeOptions),
      colorName: String(r.colorName),
      colorOptions: String(r.colorOptions),
      cellOverrides: String(r.cellOverrides),
      priceVaryOn: (r.priceVaryOn as string | null) ?? null,
      sizeGroupPrices: String(r.sizeGroupPrices),
    };
    if (row.variationsJson && !opts.force) {
      report.skipped.push(name);
      continue;
    }
    const legacy = rowToLegacy(row);
    const issues = compareLegacyAndModel({
      legacy,
      priceCents: Number(r.price),
      baseCostCents: r.baseCostCents == null ? null : Number(r.baseCostCents),
    });
    if (issues.length > 0) {
      report.mismatched.push({ name, issues });
      continue;
    }
    const model = legacyToModel(legacy);
    if (!opts.dry) {
      await client.execute({ sql: 'UPDATE "ListingProfile" SET variationsJson = ? WHERE id = ?', args: [serializeVariationModel(model), String(r.id)] });
    }
    report.written.push({
      name,
      variations: model.variations.length,
      combos: model.variations.reduce((n, v) => n * Math.max(v.values.length, 1), 1),
      overrides: model.combos.length,
      mode: model.priceMode,
    });
  }
  return report;
}
