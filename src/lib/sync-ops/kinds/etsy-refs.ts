import "server-only";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getEtsy } from "@/lib/etsy";
import { getListingDefaults } from "@/lib/settings";
import { defineSyncKind } from "../define";
import { planEtsyRefs } from "./etsy-refs-plan";

// Kargo/iade/hazirlik listeleri her sayfa yuklenisinde Etsy'den CANLI okunur (onbellek yok; bkz. load-options.ts).
// Bu tur: listeleri okur, olmayan kimliklere basvuranlari raporlar, "yenile" ile sayfalari yeniden dogrular. Etsy'ye yazmaz.
export const etsyRefsKind = defineSyncKind({
  async plan() {
    const api = await getEtsy();
    const warnings: string[] = [];
    const safe = async <T,>(label: string, fn: () => Promise<T[]>): Promise<T[] | null> => {
      try {
        return await fn();
      } catch (err) {
        warnings.push(`${label} okunamadı (${err instanceof Error ? err.message.slice(0, 120) : "hata"}); bu liste için eksik denetimi yapılmadı.`);
        return null;
      }
    };
    const [shipping, returns, readiness] = await Promise.all([
      safe("Kargo profilleri", () => api.getShippingProfiles()),
      safe("İade politikaları", () => api.getReturnPolicies()),
      safe("Hazırlık durumları", () => api.getReadinessStateDefinitions()),
    ]);
    const [profiles, listings, defaults] = await Promise.all([
      prisma.listingProfile.findMany({ select: { name: true, shippingProfileId: true, returnPolicyId: true, readinessStateId: true } }),
      prisma.listing.findMany({
        where: { OR: [{ shippingProfileId: { not: null } }, { returnPolicyId: { not: null } }, { readinessStateId: { not: null } }] },
        select: { shippingProfileId: true, returnPolicyId: true, readinessStateId: true },
      }),
      getListingDefaults(),
    ]);
    return planEtsyRefs({
      shipping: shipping?.map((s) => String(s.shipping_profile_id)) ?? null,
      returns: returns?.map((r) => String(r.return_policy_id)) ?? null,
      readiness: readiness?.map((r) => String(r.readiness_state_id)) ?? null,
      profiles,
      listings,
      defaults: {
        shippingProfileId: defaults.shippingProfileId,
        returnPolicyId: defaults.returnPolicyId,
        readinessStateId: defaults.readinessStateId,
      },
      warnings,
    });
  },
  async applyItems() {
    revalidatePath("/", "layout");
    return { applied: 1, failed: [], warnings: [] };
  },
});
