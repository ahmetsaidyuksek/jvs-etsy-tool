import "server-only";
import { createHash } from "node:crypto";
import { getBusinessScope } from "@/lib/business-scope";
import { platformPrisma as db } from "@/lib/db";
import { authorizeShopSession } from "@/lib/etsy/shop-registry";
import { shopGrants, visibleResources } from "@/lib/resource-scope";
import { invalidateShopData } from "@/lib/scoped-data";
import { rowToModel } from "@/lib/variations/legacy";
import { readShopOverrides } from "./shop-config";
import { defaultKey, groupVariationSources } from "./group-variations";
import { applySelection, resolveSelection, selectValues } from "./shop-variations";

export async function shopVariationSettings(profileId: string, expectedShop: string, form?: FormData) {
  const scope = await getBusinessScope();
  const { workspaceId, shopRecordId, session } = scope;
  if (!shopRecordId || !session || scope.delegated || expectedShop !== shopRecordId || scope.shop?.id !== expectedShop) {
    throw Error("Select the intended shop");
  }
  const view = await db.$transaction(async tx => {
    await authorizeShopSession(tx, session);
    const current = await tx.authWorkspaceShop.findFirstOrThrow({
      where: { workspaceId, id: shopRecordId, archivedAt: null }, select: { source: true },
    });
    if (current.source !== scope.shop?.source) throw Error("Shop changed");
    const grants = await shopGrants(tx, workspaceId, shopRecordId);
    const profile = await tx.listingProfile.findFirstOrThrow({
      where: { workspaceId, id: profileId, ...visibleResources("ListingProfile", shopRecordId, grants) },
    });
    const home = profile.homeShopId === shopRecordId;
    const where = { workspaceId, shopRecordId, profileId };
    const unique = { workspaceId_shopRecordId_profileId: where };
    const config = await tx.shopProfileConfig.findUnique({ where: unique });
    const patch = readShopOverrides(config?.overrides ?? "{}");
    const model = rowToModel(profile);
    const groups = (await groupVariationSources(tx, workspaceId, shopRecordId)).get(profileId) ?? [];
    const writable = home ? (await groupVariationSources(tx, workspaceId, shopRecordId, profileId)).get(profileId) ?? [] : [];
    const revision = createHash("sha256").update(JSON.stringify([where, model, groups, writable, patch.choice])).digest("hex");
    const { choice, conflict } = resolveSelection(patch.choice, groups);
    const pending = conflict || (!!choice?.length && !applySelection(model, choice));
    if (form) {
      if (revision !== form.get("revision")) throw Error("Profile or group settings changed");
      const source = String(form.get("source"));
      const local = () => selectValues(model, model.variations.map((_, i) => form.getAll("axis:" + i).map(String)));
      const group = groups.find(g => "copy:" + g.id === source);
      if (source === "group") {
        const target = writable.find(g => g.id === form.get("group"));
        if (!home || !target || form.get("confirm") !== "yes") throw Error("Review group membership");
        const key = defaultKey(workspaceId, profileId, target.id);
        if (form.get("clear") === "yes") await tx.setting.deleteMany({ where: { workspaceId, key } });
        else {
          const value = JSON.stringify(local());
          await tx.setting.upsert({ where: { workspaceId, key }, create: { workspaceId, key, value }, update: { value } });
        }
      } else {
        if (source === "inherit" && !resolveSelection(undefined, groups).conflict) delete patch.choice;
        else if (source === "template") patch.choice = [];
        else if (source === "custom") patch.choice = local();
        else if (group?.choice?.length && applySelection(model, group.choice)) patch.choice = group.choice;
        else throw Error("Invalid source");
        if (Object.keys(patch).length) {
          const overrides = JSON.stringify(patch);
          await tx.shopProfileConfig.upsert({ where: unique, create: { ...where, overrides }, update: { overrides } });
        } else await tx.shopProfileConfig.deleteMany({ where });
      }
    }
    return { model, pending, groups, writable, revision, local: patch.choice, choice, conflict: resolveSelection(undefined, groups).conflict };
  }, { timeout: 15000 });
  if (form) invalidateShopData(scope);
  return view;
}
