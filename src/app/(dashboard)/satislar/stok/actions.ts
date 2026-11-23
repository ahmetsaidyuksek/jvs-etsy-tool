"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { gridFromProfile, stockKey } from "@/lib/stock/resolve";
import { adjustStock, loadRules, setStockCell } from "@/lib/stock/service";
import { rowToLegacyView } from "@/lib/variations/legacy";

export type StockActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const id = z.string().min(1).max(40);
const text = (max: number) => z.string().trim().max(max);
const qty = z.number().int().min(-1_000_000).max(1_000_000);

function done<T>(data: T): StockActionResult<T> {
  revalidatePath("/satislar", "layout");
  revalidatePath("/");
  return { ok: true, data };
}

const productSchema = z.object({
  name: text(120).min(1),
  garmentType: text(40).optional(),
  supplierCode: text(60).optional(),
  note: text(500).optional(),
});

export async function createProductAction(input: z.input<typeof productSchema>): Promise<StockActionResult<{ id: string }>> {
  await requireSession();
  const p = productSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  if (await prisma.blankProduct.findUnique({ where: { name: p.data.name } })) return { ok: false, error: "duplicate" };
  const row = await prisma.blankProduct.create({
    data: { name: p.data.name, garmentType: p.data.garmentType || null, supplierCode: p.data.supplierCode || null, note: p.data.note ?? "" },
  });
  return done({ id: row.id });
}

export async function updateProductAction(input: z.input<typeof productSchema> & { id: string }): Promise<StockActionResult> {
  await requireSession();
  const p = productSchema.extend({ id }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const clash = await prisma.blankProduct.findFirst({ where: { name: p.data.name, NOT: { id: p.data.id } } });
  if (clash) return { ok: false, error: "duplicate" };
  await prisma.blankProduct.update({
    where: { id: p.data.id },
    data: { name: p.data.name, garmentType: p.data.garmentType || null, supplierCode: p.data.supplierCode || null, note: p.data.note ?? "" },
  });
  return done(undefined);
}

/** Bos urunu, stoklarini, hareketlerini ve eslesme kurallarini siler (yalnizca yerel veri). */
export async function deleteProductAction(input: { id: string }): Promise<StockActionResult> {
  await requireSession();
  const p = z.object({ id }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  await prisma.blankProduct.deleteMany({ where: { id: p.data.id } });
  return done(undefined);
}

const cellSchema = z.object({ productId: id, color: text(80).min(1), size: text(40).min(1) });

export async function setStockCellAction(
  input: z.input<typeof cellSchema> & { quantity?: number; threshold?: number; reason?: "manual" | "correction" },
): Promise<StockActionResult<{ quantity: number; threshold: number }>> {
  await requireSession();
  const p = cellSchema.extend({ quantity: qty.optional(), threshold: z.number().int().min(0).max(1_000_000).optional(), reason: z.enum(["manual", "correction"]).optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  if (!(await prisma.blankProduct.findUnique({ where: { id: p.data.productId }, select: { id: true } }))) return { ok: false, error: "notFound" };
  const row = await setStockCell(p.data);
  return done({ quantity: row.quantity, threshold: row.threshold });
}

export async function adjustStockAction(
  input: z.input<typeof cellSchema> & { delta: number; reason?: "manual" | "purchase" },
): Promise<StockActionResult<{ quantity: number }>> {
  await requireSession();
  const p = cellSchema.extend({ delta: qty, reason: z.enum(["manual", "purchase"]).optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  if (!(await prisma.blankProduct.findUnique({ where: { id: p.data.productId }, select: { id: true } }))) return { ok: false, error: "notFound" };
  const row = await adjustStock({ ...p.data, reason: p.data.reason ?? "manual" });
  return done({ quantity: row?.quantity ?? 0 });
}

/** Yeni renk/beden satirlari ekler (0 miktarla stok kayitlari; varsa dokunmaz). */
export async function addStockCellsAction(input: { productId: string; cells: { color: string; size: string }[] }): Promise<StockActionResult<{ count: number }>> {
  await requireSession();
  const p = z.object({ productId: id, cells: z.array(z.object({ color: text(80).min(1), size: text(40).min(1) })).min(1).max(600) }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  if (!(await prisma.blankProduct.findUnique({ where: { id: p.data.productId }, select: { id: true } }))) return { ok: false, error: "notFound" };
  const existing = await prisma.blankStock.findMany({ where: { productId: p.data.productId }, select: { color: true, size: true } });
  const have = new Set(existing.map((s) => stockKey(p.data.productId, s.color, s.size)));
  const fresh = p.data.cells.filter((c, i, a) => !have.has(stockKey(p.data.productId, c.color, c.size)) && a.findIndex((x) => stockKey("", x.color, x.size) === stockKey("", c.color, c.size)) === i);
  if (fresh.length) await prisma.blankStock.createMany({ data: fresh.map((c) => ({ productId: p.data.productId, color: c.color.trim(), size: c.size.trim(), quantity: 0, threshold: 0 })) });
  return done({ count: fresh.length });
}

/** Profilin renkleri ve eslestirme kurallarindan bu urunun stok izgarasini doldurur. */
export async function seedGridFromProfileAction(input: { productId: string; profileId: string }): Promise<StockActionResult<{ count: number }>> {
  await requireSession();
  const p = z.object({ productId: id, profileId: id }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const [profile, rules] = await Promise.all([prisma.listingProfile.findUnique({ where: { id: p.data.profileId } }), loadRules()]);
  if (!profile) return { ok: false, error: "notFound" };
  const legacy = rowToLegacyView(profile);
  const cells = gridFromProfile(rules, profile.id, p.data.productId, legacy.sizes.map((s) => s.value), legacy.colors.map((c) => c.value));
  if (cells.length === 0) return { ok: true, data: { count: 0 } };
  return addStockCellsAction({ productId: p.data.productId, cells });
}

const ruleSchema = z.object({ profileId: id, sizePrefix: text(60), productId: id });

export async function saveRuleAction(input: z.input<typeof ruleSchema>): Promise<StockActionResult> {
  await requireSession();
  const p = ruleSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const [profile, product] = await Promise.all([
    prisma.listingProfile.findUnique({ where: { id: p.data.profileId }, select: { id: true } }),
    prisma.blankProduct.findUnique({ where: { id: p.data.productId }, select: { id: true } }),
  ]);
  if (!profile || !product) return { ok: false, error: "notFound" };
  await prisma.profileStockRule.upsert({
    where: { profileId_sizePrefix: { profileId: p.data.profileId, sizePrefix: p.data.sizePrefix } },
    create: p.data,
    update: { productId: p.data.productId },
  });
  return done(undefined);
}

export async function deleteRuleAction(input: { id: string }): Promise<StockActionResult> {
  await requireSession();
  const p = z.object({ id }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  await prisma.profileStockRule.deleteMany({ where: { id: p.data.id } });
  return done(undefined);
}
