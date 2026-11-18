// Prisma calisma zamani veri modelinden (modeller/alanlar) + SQLite PRAGMA table_info'dan
// (zorunluluk / birincil anahtar) genel model metasi uretir. Saf: DB/Prisma import etmez.
import type { FieldMeta } from "./fields";

export type RuntimeField = {
  name: string;
  kind: string; // scalar | object | enum
  type: string;
};
export type RuntimeModels = Record<string, { fields: RuntimeField[] }>;
export type TableColumn = { name: string; notnull: number; pk: number };

export type ModelMeta = {
  name: string;
  /** Yalnizca skaler alanlar (iliski alanlari gizli). */
  fields: FieldMeta[];
  /** Tek sutunlu birincil anahtar; bilesik/yoksa null (satir duzenleme/silme kapali). */
  pk: string | null;
};

const SCALAR_KINDS = new Set(["scalar", "enum"]);

export function buildModelMeta(
  name: string,
  model: { fields: RuntimeField[] },
  columns: TableColumn[],
): ModelMeta {
  const byName = new Map(columns.map((c) => [c.name, c]));
  const fields: FieldMeta[] = model.fields
    .filter((f) => SCALAR_KINDS.has(f.kind))
    .map((f) => {
      const col = byName.get(f.name);
      return {
        name: f.name,
        type: f.kind === "enum" ? "String" : f.type,
        isRequired: col ? Number(col.notnull) === 1 || Number(col.pk) > 0 : true,
        isId: col ? Number(col.pk) > 0 : false,
        // @updatedAt DB'de iz birakmaz; Prisma'nin yaygin adlandirmasi
        isUpdatedAt: f.type === "DateTime" && f.name === "updatedAt",
      };
    });
  const pks = fields.filter((f) => f.isId);
  return { name, fields, pk: pks.length === 1 ? pks[0].name : null };
}

export function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}
