import "server-only";
import { prisma } from "@/lib/db";
import { buildListingInputFromProfile } from "@/lib/profiles/build-listing";
import { compatibleColors } from "@/lib/profiles/colors";
import { SKU_MAX_LENGTH, profileCode } from "@/lib/profiles/sku";
import { INK_TONES, type InkTone, type ProfileDTO } from "@/lib/profiles/types";
import { createListing } from "@/lib/repositories/listings";
import { getProfile } from "@/lib/repositories/profiles";
import {
  createDraftsSchema,
  type CreateDraftsInput,
  type CreateDraftsOutcome,
  type SkippedCombination,
} from "./types";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class DraftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DraftError";
  }
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002";
}

function asInkTone(v: string): InkTone {
  return (INK_TONES as readonly string[]).includes(v) ? (v as InkTone) : "any";
}

function noColorsReason(inkTone: InkTone): string {
  return inkTone === "light" ? "açık mürekkepli tasarım, profilde koyu renk yok" : "koyu mürekkepli tasarım, profilde açık renk yok";
}

/** `<SKU kodu>-<profil kodu>` (en fazla 32 karakter, [A-Z0-9-]); cakismada -2, -3... eklenir. */
export function baseListingSku(skuCode: string, profileName: string): string {
  return `${skuCode}-${profileCode(profileName)}`.slice(0, SKU_MAX_LENGTH).replace(/-+$/, "");
}

export function withSuffix(base: string, n: number): string {
  if (n <= 1) return base;
  const suffix = `-${n}`;
  return `${base.slice(0, SKU_MAX_LENGTH - suffix.length).replace(/-+$/, "")}${suffix}`;
}

/**
 * Secilen SKU x profil kombinasyonlari icin taslak ilan olusturur.
 * Sira: (1) ilan zaten varsa atla, (2) profilde renk var ama SKU'nun murekkebine uyan yoksa atla,
 * (3) ilan olustur. Benzersizlik (skuId, profileId) veritabaninda da zorunludur;
 * yaris durumunda P2002 "zaten var" sayilir. Yalnizca durumu "ready" olan SKU'lar kullanilabilir.
 */
export async function createDrafts(input: CreateDraftsInput): Promise<CreateDraftsOutcome> {
  const parsed = createDraftsSchema.safeParse(input);
  if (!parsed.success) throw new DraftError(parsed.error.issues[0]?.message ?? "Geçersiz istek.");
  const { skuIds, profileIds } = parsed.data;

  const [skuRows, profileRows] = await Promise.all([
    prisma.sku.findMany({ where: { id: { in: skuIds } }, include: { _count: { select: { designs: true } } } }),
    prisma.listingProfile.findMany({ where: { id: { in: profileIds } }, select: { id: true, isActive: true, name: true } }),
  ]);

  if (skuRows.length !== skuIds.length) throw new DraftError("Bazı tasarımlar bulunamadı. Sayfayı yenileyin.");
  if (profileRows.length !== profileIds.length) throw new DraftError("Bazı profiller bulunamadı. Sayfayı yenileyin.");

  const notReady = skuRows.filter((s) => s.status !== "ready");
  if (notReady.length > 0) {
    throw new DraftError(`Dosyası yüklenmemiş tasarımlar seçilemez: ${notReady.map((s) => s.code).join(", ")}`);
  }
  const inactive = profileRows.filter((p) => !p.isActive);
  if (inactive.length > 0) {
    throw new DraftError(`Pasif profiller kullanılamaz: ${inactive.map((p) => p.name).join(", ")}`);
  }

  const skus = skuIds.map((id) => skuRows.find((s) => s.id === id)!);
  const profiles: ProfileDTO[] = [];
  for (const id of profileIds) {
    const p = await getProfile(id);
    if (!p) throw new DraftError("Bazı profiller bulunamadı. Sayfayı yenileyin.");
    profiles.push(p);
  }

  const existing = await prisma.listing.findMany({
    where: { skuId: { in: skuIds }, profileId: { in: profileIds } },
    select: { skuId: true, profileId: true },
  });
  const existingKeys = new Set(existing.map((e) => `${e.skuId}|${e.profileId}`));

  const outcome: CreateDraftsOutcome = { created: 0, skippedExisting: 0, skippedNoColors: [], failed: [], ids: [] };
  const usedSkus = new Set<string>();

  for (const sku of skus) {
    const inkTone = asInkTone(sku.inkTone);
    for (const profile of profiles) {
      const pair: Omit<SkippedCombination, "reason"> = { designName: sku.displayName, profileName: profile.name };

      if (existingKeys.has(`${sku.id}|${profile.id}`)) {
        outcome.skippedExisting++;
        continue;
      }

      if (profile.colors.length > 0 && compatibleColors(profile.colors, inkTone).length === 0) {
        outcome.skippedNoColors.push({ ...pair, reason: noColorsReason(inkTone) });
        continue;
      }

      const base = buildListingInputFromProfile(profile, {
        skuCode: sku.code,
        inkTone,
        designCount: sku._count.designs,
        sectionId: sku.sectionId,
        skuId: sku.id,
      });
      // Listing SKU'su Toplu Duzenle'de eslestirme anahtari: veritabaninda ve bu calismada benzersiz olmali.
      const root = baseListingSku(sku.code, profile.name);
      let listingSku = root;
      for (let n = 1; ; n++) {
        listingSku = withSuffix(root, n);
        if (usedSkus.has(listingSku)) continue;
        const clash = await prisma.listing.findFirst({ where: { sku: listingSku }, select: { id: true } });
        if (!clash) break;
      }
      usedSkus.add(listingSku);

      try {
        const created = await createListing({ ...base, sku: listingSku });
        outcome.created++;
        outcome.ids.push(created.id);
        existingKeys.add(`${sku.id}|${profile.id}`);
      } catch (err) {
        if (isUniqueViolation(err)) {
          outcome.skippedExisting++;
          continue;
        }
        const issues = (err as { issues?: { message?: string }[] } | null)?.issues;
        const message =
          issues?.[0]?.message ?? (err instanceof Error && err.message ? err.message.slice(0, 200) : "Bilinmeyen hata");
        outcome.failed.push({ ...pair, reason: message });
      }
    }
  }

  return outcome;
}
