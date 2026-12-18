import "server-only";
import { prisma } from "@/lib/db";
import {
  buildModelMeta,
  lowerFirst,
  type ModelMeta,
  type RuntimeModels,
  type TableColumn,
} from "./models";
import { isSensitiveField } from "./fields";

type Delegate = {
  count(args?: unknown): Promise<number>;
  findMany(args?: unknown): Promise<Record<string, unknown>[]>;
  findUnique(args: unknown): Promise<Record<string, unknown> | null>;
  update(args: unknown): Promise<Record<string, unknown>>;
  delete(args: unknown): Promise<Record<string, unknown>>;
};

let cache: Promise<Map<string, ModelMeta>> | null = null;

function runtimeModels(): RuntimeModels {
  // Prisma 7 prisma-client uretecinde Prisma.dmmf yok; istemcinin calisma zamani veri modeli kullanilir.
  const rdm = (prisma as unknown as {
    _runtimeDataModel?: { models?: RuntimeModels };
  })._runtimeDataModel;
  if (!rdm?.models) throw new Error("Could not read the Prisma data model");
  return rdm.models;
}

async function loadModels(): Promise<Map<string, ModelMeta>> {
  const models = runtimeModels();
  const out = new Map<string, ModelMeta>();
  for (const name of Object.keys(models).sort()) {
    // name yalnizca Prisma veri modelinden gelir (kullanici girdisi degil)
    const rows = await prisma.$queryRawUnsafe<
      { name: string; notnull: unknown; pk: unknown }[]
    >(`PRAGMA table_info("${name.replace(/"/g, "")}")`);
    const columns: TableColumn[] = rows.map((r) => ({
      name: String(r.name),
      notnull: Number(r.notnull),
      pk: Number(r.pk),
    }));
    out.set(name, buildModelMeta(name, models[name], columns));
  }
  return out;
}

export async function getModels(): Promise<Map<string, ModelMeta>> {
  if (!cache) {
    cache = loadModels().catch((e) => {
      cache = null;
      throw e;
    });
  }
  return cache;
}

export async function getModel(name: string): Promise<ModelMeta | null> {
  return (await getModels()).get(name) ?? null;
}

function delegate(model: ModelMeta): Delegate {
  const d = (prisma as unknown as Record<string, Delegate | undefined>)[
    lowerFirst(model.name)
  ];
  if (!d) throw new Error(`Database delegate not found: ${model.name}`);
  return d;
}

export async function countRows(model: ModelMeta): Promise<number> {
  return delegate(model).count();
}

export const PAGE_SIZE = 50;

export type RowQuery = {
  page: number;
  q: string;
  sort: string | null;
  dir: "asc" | "desc";
};

export async function queryRows(model: ModelMeta, query: RowQuery) {
  const d = delegate(model);
  const stringFields = model.fields.filter((f) => f.type === "String");
  const where =
    query.q && stringFields.length
      ? { OR: stringFields.map((f) => ({ [f.name]: { contains: query.q } })) }
      : undefined;
  const sortField = model.fields.find((f) => f.name === query.sort);
  const orderBy = sortField
    ? { [sortField.name]: query.dir }
    : model.pk
      ? { [model.pk]: "asc" }
      : undefined;
  const [total, rows] = await Promise.all([
    d.count({ where }),
    d.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { total, rows };
}

function pkWhere(model: ModelMeta, id: string): Record<string, unknown> {
  const f = model.fields.find((x) => x.name === model.pk);
  return { [model.pk as string]: f && f.type === "Int" ? Number(id) : id };
}

export async function getRow(model: ModelMeta, id: string) {
  if (!model.pk) return null;
  return delegate(model).findUnique({ where: pkWhere(model, id) });
}

export async function updateRow(
  model: ModelMeta,
  id: string,
  data: Record<string, unknown>,
) {
  if (!model.pk) throw new Error("No primary key");
  return delegate(model).update({ where: pkWhere(model, id), data });
}

export async function deleteRow(model: ModelMeta, id: string) {
  if (!model.pk) throw new Error("No primary key");
  return delegate(model).delete({ where: pkWhere(model, id) });
}

/** Satirdaki gizli sutun degerlerini maskeler: istemciye asla ham gizli deger gonderilmez. */
export function sensitiveFieldNames(
  model: ModelMeta,
  row: Record<string, unknown>,
): Set<string> {
  return new Set(
    model.fields.filter((f) => isSensitiveField(f.name, row)).map((f) => f.name),
  );
}
