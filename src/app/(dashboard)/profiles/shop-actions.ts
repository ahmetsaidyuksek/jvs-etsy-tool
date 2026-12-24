"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { invalidateShopData } from "@/lib/scoped-data";
import { getBusinessScope } from "@/lib/business-scope";
import { prisma, sharedPrisma } from "@/lib/db";
import { toCents } from "@/lib/listing-types";
import { profileInputSchema } from "@/lib/profiles/types";
import { rowToModel } from "@/lib/variations/legacy";
import { amountRows, shopFields, type ShopAmounts, type ShopOverrides } from "@/lib/profiles/shop-config";

export async function saveShopConfig(profileId: string, expectedShop: string, form: FormData) {
  await requireSession();
  const scope = await getBusinessScope();
  const { shopRecordId, workspaceId } = scope;
  if (!shopRecordId || shopRecordId !== expectedShop) throw new Error("Shop changed. Reload the profile.");
  const profile = await sharedPrisma.listingProfile.findUnique({ where: { id: profileId } });
  if (!profile) throw new Error("Profile not found.");
  const patch: ShopOverrides = {};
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
  revalidatePath("/profiles", "layout");
}
