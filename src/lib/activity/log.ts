import "server-only";
import { prisma } from "@/lib/db";
import { serializeDetails, normalizeLevel, type ActivityLevel } from "./model";

export type ActivityInput = {
  /** "<kategori>.<islem>", ornegin "trash.delete" (bkz. model.ts ACTIVITY_CATEGORIES) */
  action: string;
  entityType: string;
  entityId?: string | null;
  label: string;
  /** Gizli bilgi icermemeli; anahtarlar ayrica filtrelenir (token/secret/password...) */
  details?: Record<string, unknown>;
  level?: ActivityLevel;
};

/**
 * Etkinlik gunlugune satir ekler. ASLA atmaz: hata yutulur ve (hassas veri olmadan) yalnizca hata adi yazilir.
 * Ana islemi yavaslatmamak/bozmamak icin cagirirken `await` etmek serbesttir ama zorunlu degildir.
 */
export async function logActivity(input: ActivityInput): Promise<void> {
  try {
    await prisma.activityLog.create({
      data: {
        action: input.action.slice(0, 80),
        entityType: input.entityType.slice(0, 40),
        entityId: input.entityId ? input.entityId.slice(0, 64) : null,
        label: input.label.slice(0, 300),
        details: serializeDetails(input.details ?? {}),
        level: normalizeLevel(input.level),
      },
    });
  } catch (err) {
    console.error("[activity] Could not write log:", err instanceof Error ? err.name : "error");
  }
}
