import "server-only";
import { prisma } from "@/lib/db";
import { buildListingInputFromProfile } from "@/lib/profiles/build-listing";
import { compatibleColors } from "@/lib/profiles/colors";
import { generateSku } from "@/lib/profiles/sku";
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

/**
 * Secilen tasarim x profil kombinasyonlari icin taslak ilan olusturur.
 * Sira: (1) ilan zaten varsa atla, (2) profilde renk var ama tasarimin murekkebine uyan yoksa atla,
 * (3) ilan olustur (SKU ile). Benzersizlik (designId, profileId) veritabaninda da zorunludur;
 * yaris durumunda P2002 "zaten var" sayilir.
 */
export async function createDrafts(input: CreateDraftsInput): Promise<CreateDraftsOutcome> {
  const parsed = createDraftsSchema.safeParse(input);
  if (!parsed.success) throw new DraftError(parsed.error.issues[0]?.message ?? "Geçersiz istek.");
  const { designIds, profileIds } = parsed.data;

  const [designRows, profileRows] = await Promise.all([
    prisma.design.findMany({ where: { id: { in: designIds } } }),
    prisma.listingProfile.findMany({ where: { id: { in: profileIds } }, select: { id: true, isActive: true, name: true } }),
  ]);

  if (designRows.length !== designIds.length) throw new DraftError("Bazı tasarımlar bulunamadı. Sayfayı yenileyin.");
  if (profileRows.length !== profileIds.length) throw new DraftError("Bazı profiller bulunamadı. Sayfayı yenileyin.");

  const missing = designRows.filter((d) => d.isMissing);
  if (missing.length > 0) {
    throw new DraftError(`Drive'da bulunamayan tasarımlar seçilemez: ${missing.map((d) => d.displayName).join(", ")}`);
  }
  const inactive = profileRows.filter((p) => !p.isActive);
  if (inactive.length > 0) {
    throw new DraftError(`Pasif profiller kullanılamaz: ${inactive.map((p) => p.name).join(", ")}`);
  }

  const designs = designIds.map((id) => designRows.find((d) => d.id === id)!);
  const profiles: ProfileDTO[] = [];
  for (const id of profileIds) {
    const p = await getProfile(id);
    if (!p) throw new DraftError("Bazı profiller bulunamadı. Sayfayı yenileyin.");
    profiles.push(p);
  }

  const existing = await prisma.listing.findMany({
    where: { designId: { in: designIds }, profileId: { in: profileIds } },
    select: { designId: true, profileId: true },
  });
  const existingKeys = new Set(existing.map((e) => `${e.designId}|${e.profileId}`));

  const outcome: CreateDraftsOutcome = { created: 0, skippedExisting: 0, skippedNoColors: [], failed: [], ids: [] };
  const usedSkus = new Set<string>();

  for (const design of designs) {
    const inkTone = asInkTone(design.inkTone);
    for (const profile of profiles) {
      const pair: Omit<SkippedCombination, "reason"> = { designName: design.displayName, profileName: profile.name };

      if (existingKeys.has(`${design.id}|${profile.id}`)) {
        outcome.skippedExisting++;
        continue;
      }

      if (profile.colors.length > 0 && compatibleColors(profile.colors, inkTone).length === 0) {
        outcome.skippedNoColors.push({ ...pair, reason: noColorsReason(inkTone) });
        continue;
      }

      const base = buildListingInputFromProfile(profile, {
        designName: design.displayName,
        inkTone,
        nicheId: design.nicheId,
        designId: design.id,
      });
      // SKU, Toplu Duzenle'de eslestirme anahtari: veritabaninda ve bu calismada benzersiz olmali.
      let sku = "";
      for (let attempt = 0; attempt < 20; attempt++) {
        sku = generateSku({
          profileName: profile.name,
          designName: design.displayName,
          designId: design.id,
          profileId: profile.id,
          attempt,
        });
        if (usedSkus.has(sku)) continue;
        const clash = await prisma.listing.findFirst({ where: { sku }, select: { id: true } });
        if (!clash) break;
        usedSkus.add(sku);
      }
      usedSkus.add(sku);

      try {
        const created = await createListing({ ...base, sku });
        outcome.created++;
        outcome.ids.push(created.id);
        existingKeys.add(`${design.id}|${profile.id}`);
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
