// Calisma kapsami (Tur + Marka): Profiller, Renkler ve Mockup sablonlari sayfalari secili katalog ana turu / markasi
// altinda calisir. Secim cerezde saklanir (tum sayfalarda ayni); bos = tumu.
import "server-only";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { profileModelIds } from "@/lib/brand-catalog/multi-profile";

import { createHash } from "node:crypto";
import { getBusinessScope } from "@/lib/business-scope";

export async function scopeCookieName() {
  const { workspaceId } = await getBusinessScope();
  return "jvs_scope_" + createHash("sha256").update(workspaceId).digest("hex").slice(0, 24);
}
export type Scope = { categoryId: string; brandId: string };
export type ScopeTree = { id: string; name: string; brands: { id: string; name: string }[] }[];
export type ScopeState = { scope: Scope; tree: ScopeTree; /** Kapsamdaki model kimlikleri; null = tum katalog */ modelIds: string[] | null };

function parse(raw: string | undefined): Partial<Scope> {
  try {
    const j = JSON.parse(raw ?? "") as Partial<Scope>;
    return { categoryId: typeof j.categoryId === "string" ? j.categoryId : undefined, brandId: typeof j.brandId === "string" ? j.brandId : "" };
  } catch {
    return {};
  }
}

/** Secili kapsam (cerez yoksa ilk ana tur, tum markalar) + secim agaci + kapsamdaki modeller. */
export async function getScope(): Promise<ScopeState> {
  const cats = await prisma.catalogCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, brands: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } } },
  });
  const tree: ScopeTree = cats.map((c) => ({ id: c.id, name: c.name, brands: c.brands }));
  const saved = parse((await cookies()).get(await scopeCookieName())?.value);
  let categoryId = saved.categoryId === undefined ? (tree[0]?.id ?? "") : saved.categoryId;
  if (categoryId && !tree.some((c) => c.id === categoryId)) categoryId = tree[0]?.id ?? "";
  const cat = tree.find((c) => c.id === categoryId);
  const brandId = cat && saved.brandId && cat.brands.some((b) => b.id === saved.brandId) ? saved.brandId : "";
  if (!categoryId) return { scope: { categoryId: "", brandId: "" }, tree, modelIds: null };
  const models = await prisma.catalogModel.findMany({ where: brandId ? { brandId } : { brand: { categoryId } }, select: { id: true } });
  return { scope: { categoryId, brandId }, tree, modelIds: models.map((m) => m.id) };
}

/** Kapsamdaki profiller: modellerinden biri kapsamda olanlar (modeli olmayan profiller yalnizca "Tumu"nde). */
export async function profileIdsInScope(modelIds: string[] | null): Promise<Set<string> | null> {
  if (!modelIds) return null;
  const set = new Set(modelIds);
  const rows = await prisma.listingProfile.findMany({ select: { id: true, catalogStyle: true, catalogModels: true } });
  return new Set(rows.filter((p) => profileModelIds(p).some((id) => set.has(id))).map((p) => p.id));
}

/**
 * Kapsamda gosterilecek renkler: kapsamdaki modellerde olanlar + hicbir modelde olmayanlar (yeni eklenen renk kaybolmasin).
 * Yalnizca baska tur/markanin modellerinde olan renkler gizlenir. null = tumu.
 */
export async function colorIdsInScope(modelIds: string[] | null): Promise<string[] | null> {
  if (!modelIds) return null;
  const set = new Set(modelIds);
  const links = await prisma.catalogModelColor.findMany({ select: { modelId: true, colorId: true } });
  const used = new Set(links.map((l) => l.colorId));
  const mine = new Set(links.filter((l) => set.has(l.modelId)).map((l) => l.colorId));
  const all = await prisma.mockupColor.findMany({ select: { id: true } });
  return all.map((c) => c.id).filter((id) => mine.has(id) || !used.has(id));
}
