"use server";

import { loadEtsyOptions } from "@/lib/etsy/load-options";

import { revalidatePath } from "next/cache";
import { shopVariationSettings } from "@/lib/profiles/variation-service";
import { requireSession } from "@/lib/auth";
import { invalidateShopData } from "@/lib/scoped-data";
import { getBusinessScope } from "@/lib/business-scope";
import { sharedPrisma, prisma } from "@/lib/db";
import { toCents } from "@/lib/listing-types";
import { profileInputSchema } from "@/lib/profiles/types";
import { rowToModel } from "@/lib/variations/legacy";
import { readShopOverrides, amountRows, shopFields, type ShopAmounts, type ShopOverrides } from "@/lib/profiles/shop-config";

export async function saveVariationChoice(profileId: string, expectedShop: string, _previous: string, form: FormData) {
  await requireSession();
  try {
    await shopVariationSettings(profileId, expectedShop, form);
  } catch { return "invalid"; }
  revalidatePath("/profiles", "layout");
  revalidatePath("/new-product");
  return "saved";
}

export async function saveShopConfig(profileId: string, expectedShop: string, form: FormData) {
  await requireSession();
  const scope = await getBusinessScope();
  const { shopRecordId, workspaceId } = scope;
  if (!shopRecordId || shopRecordId !== expectedShop) throw new Error("Shop changed. Reload the profile.");
  const profile = await sharedPrisma.listingProfile.findUnique({ where: { id: profileId } });
  if (!profile) throw new Error("Profile not found.");
  const existing = await prisma.shopProfileConfig.findFirst({ where: { workspaceId, shopRecordId, profileId } });
  const { choice } = readShopOverrides(existing?.overrides ?? "{}");
  const patch: ShopOverrides = choice ? { choice } : {};
  for (const key of shopFields) {
    if (!form.has("override-" + key)) continue;
    const value = String(form.get(key) ?? "").trim();
    const fields = profileInputSchema.shape;
    switch (key) {
      case "price":
        patch.price = toCents(fields.price.parse(Number(value)));
        break;
      case "baseCostCents":
      case "buyerShippingCents":
        patch[key] = value ? toCents(fields.baseCost.parse(Number(value))!) : null;
        break;
      case "quantity":
      case "taxonomyId":
        patch[key] = fields[key].parse(Number(value));
        break;
      case "tags":
      case "productionPartnerIds":
        patch[key] = JSON.stringify(fields[key].parse(value.split(",").map(x => x.trim()).filter(Boolean)));
        break;
      case "shippingProfileId":
      case "returnPolicyId":
      case "readinessStateId":
        if (value && !/^\d{1,30}$/.test(value)) throw new Error("Invalid policy ID.");
        patch[key] = value || null;
        break;
      default:
        patch[key] = fields[key].parse(value);
    }
  }
  // A stale form may contain valid numeric identifiers from a different
  // shop. Resolve them against this shop's own policy and partner lists.
  if (patch.shippingProfileId || patch.returnPolicyId || patch.readinessStateId || patch.productionPartnerIds) {
    const options = await loadEtsyOptions();
    const valid = (value: unknown, list: { value: string }[]) => !value || list.some(option => option.value === value);
    const partners: string[] = JSON.parse(String(patch.productionPartnerIds ?? "[]"));
    if (!valid(patch.shippingProfileId, options.shippingProfiles) || !valid(patch.returnPolicyId, options.returnPolicies) ||
        !valid(patch.readinessStateId, options.readinessStates) || partners.some(id => !valid(id, options.productionPartners))) {
      throw new Error("Unavailable settings for this shop.");
    }
  }
  const amounts: ShopAmounts = {};
  for (const { key } of amountRows(rowToModel(profile), profile.price, profile.baseCostCents)) {
    const price = String(form.get("price-" + key) ?? "").trim();
    const cost = String(form.get("cost-" + key) ?? "").trim();
    if (!price && !cost) continue;
    amounts[key] = {};
    if (price) amounts[key].priceCents = toCents(profileInputSchema.shape.price.parse(Number(price)));
    if (cost) amounts[key].costCents = toCents(profileInputSchema.shape.baseCost.parse(Number(cost))!);
  }
  if (Object.keys(amounts).length) patch.amounts = amounts;
  const where = { workspaceId, shopRecordId, profileId };
  if (Object.keys(patch).length) {
    const overrides = JSON.stringify(patch);
    await prisma.shopProfileConfig.upsert({
      where: { workspaceId_shopRecordId_profileId: where },
      create: { ...where, overrides },
      update: { overrides },
    });
  } else {
    await prisma.shopProfileConfig.deleteMany({ where });
  }
  invalidateShopData(scope);
  revalidatePath("/new-product");
  revalidatePath("/profiles", "layout");
}
