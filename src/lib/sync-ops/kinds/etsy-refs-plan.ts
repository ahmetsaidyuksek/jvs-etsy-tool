// Etsy kargo/iade/hazirlik: SAF planlama. Veri enjekte edilir.
import { buildPlan, type SyncPlan, type SyncPlanItem } from "../types";

export type RefKind = "shipping" | "return" | "readiness";
const REF_LABELS: Record<RefKind, string> = { shipping: "Shipping profile", return: "Return policy", readiness: "Processing status" };

export type EtsyRefsInput = {
  /** Etsy'de bulunan kimlikler (null: bu liste okunamadi, eksik denetimi yapilmaz) */
  shipping: string[] | null;
  returns: string[] | null;
  readiness: string[] | null;
  profiles: { name: string; shippingProfileId: string | null; returnPolicyId: string | null; readinessStateId: string | null }[];
  /** Ilanlarin basvurdugu kimlikler (yalnizca sayim icin) */
  listings: { shippingProfileId: string | null; returnPolicyId: string | null; readinessStateId: string | null }[];
  defaults: { shippingProfileId: string | null; returnPolicyId: string | null; readinessStateId: string | null };
  /** Okuma hatalari (Turkce) */
  warnings?: string[];
};

export function planEtsyRefs(input: EtsyRefsInput): SyncPlan {
  const found: Record<RefKind, Set<string> | null> = {
    shipping: input.shipping ? new Set(input.shipping) : null,
    return: input.returns ? new Set(input.returns) : null,
    readiness: input.readiness ? new Set(input.readiness) : null,
  };
  const fieldOf: Record<RefKind, "shippingProfileId" | "returnPolicyId" | "readinessStateId"> = {
    shipping: "shippingProfileId",
    return: "returnPolicyId",
    readiness: "readinessStateId",
  };

  const items: SyncPlanItem[] = [
    // Yalnizca bilgi: listeler her sayfada zaten canli okunur. Bekleyen is SAYILMAZ (eskiden "update" idi ve
    // gece kontrolu her gun 1 bekleyen is gosterip senkron istiyordu).
    {
      id: "refresh",
      action: "unchanged",
      label: "Etsy options loaded",
      detail: `Etsy returned ${input.shipping?.length ?? "?"} shipping profiles, ${input.returns?.length ?? "?"} return policies and ${input.readiness?.length ?? "?"} processing statuses. Menus refresh automatically.`,
    },
  ];

  for (const kind of ["shipping", "return", "readiness"] as RefKind[]) {
    const set = found[kind];
    if (!set) continue;
    const field = fieldOf[kind];
    // kimlik -> basvuranlar
    const missing = new Map<string, { profiles: string[]; listingCount: number; isDefault: boolean }>();
    const entry = (id: string) => {
      let e = missing.get(id);
      if (!e) missing.set(id, (e = { profiles: [], listingCount: 0, isDefault: false }));
      return e;
    };
    for (const p of input.profiles) {
      const id = p[field];
      if (id && !set.has(id)) entry(id).profiles.push(p.name);
    }
    for (const l of input.listings) {
      const id = l[field];
      if (id && !set.has(id)) entry(id).listingCount++;
    }
    const d = input.defaults[field];
    if (d && !set.has(d)) entry(d).isDefault = true;

    for (const [id, e] of missing) {
      const parts: string[] = [];
      if (e.profiles.length) parts.push(`profil: ${e.profiles.join(", ")}`);
      if (e.listingCount) parts.push(`${e.listingCount} listings`);
      if (e.isDefault) parts.push("Settings default");
      items.push({
        id: `missing:${kind}:${id}`,
        action: "mark-missing",
        label: `${REF_LABELS[kind]} #${id} not found on Etsy`,
        detail: `Used by ${parts.join("; ")}. Nothing will change. You may need to select a replacement.`,
        informational: true,
      });
    }
  }

  return buildPlan("etsy-refs", "Etsy shipping / returns / processing", items, input.warnings ?? []);
}
