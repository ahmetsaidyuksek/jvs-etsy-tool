import "server-only";
import { notify } from "@/lib/notifications/service";
import { prisma } from "@/lib/db";
import { logActivity } from "./log";

/** Etsy gonderim sonucu (tek veya toplu; toplu gonderimde istemci her ilan icin tek tek cagirir). Deneme (dry run) loglanmaz. */
export async function logListingPush(id: string, error?: string): Promise<void> {
  try {
    const l = await prisma.listing.findUnique({ where: { id }, select: { title: true, sku: true, etsyListingId: true } });
    const name = l?.sku || l?.title || id;
    await logActivity({
      action: "etsy.push",
      entityType: "listing",
      entityId: id,
      label: error ? `Etsy'ye gönderilemedi: ${name}` : `Etsy'ye gönderildi: ${name}`,
      details: { code: l?.sku ?? null, etsyListingId: l?.etsyListingId ?? null, error: error ?? null },
      level: error ? "error" : "info",
    });
    if (error) {
      await notify({
        kind: "pushFailed",
        vars: { name: String(name).slice(0, 80), error: error.slice(0, 160) },
        href: `/listings/${id}`,
        dedupeKey: `pushFailed:${id}:${new Date().toISOString().slice(0, 13)}`,
      });
    }
  } catch {
    // Gunluk yazimi ana islemi asla bozmaz.
  }
}
