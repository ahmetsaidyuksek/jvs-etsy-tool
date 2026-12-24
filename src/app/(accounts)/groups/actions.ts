"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireAccountSession } from "@/lib/auth";
import { currentShopState, assertMutationScope, SHOP_VIEW_COOKIE, encodeShopView, ALL_SHOPS } from "@/lib/etsy/shop-view";
import { editShopGroup, type ShopGroupChange } from "@/lib/shop-group-editor";
import { getT } from "@/lib/i18n/server";

export async function saveShopGroup(_previous: string | null, form: FormData): Promise<string | null> {
  const session = await requireAccountSession();
  const { t } = await getT();
  const operation = form.get("operation");
  if (operation !== "create" && operation !== "update" && operation !== "delete") return t("shopGroups.invalid");
  const { view } = await currentShopState(session);
  await assertMutationScope(session, view);
  const change: ShopGroupChange = {
    operation, name: String(form.get("name") ?? ""), id: String(form.get("id") ?? ""),
    version: String(form.get("version") ?? ""), shops: form.getAll("shop").map(String),
    acknowledge: form.get("acknowledge") === "yes", preserve: form.get("preserve") === "yes",
  };
  let destination: string;
  try {
    const result = await editShopGroup(session, change);
    if (typeof result === "string") {
      if (result === "stale") return t("shopGroups.stale");
      if (result === "drafts") return t("shopGroups.drafts");
      if (result === "linked") return t("shopGroups.linked");
      if (result === "confirm") return t("shopGroups.confirm");
      return t("shopGroups.invalid");
    }
    if (!result.id && view.groupId === change.id) {
      (await cookies()).set(SHOP_VIEW_COOKIE, await encodeShopView(session, ALL_SHOPS), {
        httpOnly: true, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production",
      });
    }
    destination = result.id ? "/groups?id=" + encodeURIComponent(result.id) + "&saved=1" : "/groups?deleted=1";
  } catch { return t("shopGroups.invalid"); }
  revalidatePath("/", "layout");
  redirect(destination);
}
