"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccountSession } from "@/lib/auth";
import { currentShopState, assertMutationScope, saveShopSelection, ALL_SHOPS } from "@/lib/etsy/shop-view";
import { editShopGroup, type ShopGroupChange } from "@/lib/shop-group-editor";
import { getT } from "@/lib/i18n/server";
import {updateTags} from "@/lib/tag-editor";
import {tagLabels} from "@/lib/i18n/dictionaries/tags";
import {shopLibrary} from "@/lib/i18n/dictionaries/shop-library";

export async function saveResourceTags(_previous:string|null,form:FormData){
  const session=await requireAccountSession();
  const {view}=await currentShopState(session);
  await assertMutationScope(session,view);
  const {locale}=await getT(),d=tagLabels[locale],library=shopLibrary[locale];
  const tags=form.getAll("tag");
  try{
    await updateTags(session,{revision:form.get("revision"),operation:form.get("operation"),items:form.getAll("item"),
      tags:tags.length?tags:undefined,mode:form.get("mode"),confirm:form.get("confirm")==="yes"});
  }catch(error){
    if(error instanceof Error && error.message==="stale")return d.stale;
    if(error instanceof Error && error.message==="hierarchy")return d.hierarchy;
    if(error instanceof Error && error.message==="drafts")return library.drafts;
    return library.blocked;
  }
  revalidatePath("/","layout");
  return library.saved;
}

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
      await saveShopSelection(session, ALL_SHOPS);
    }
    destination = result.id ? "/groups?id=" + encodeURIComponent(result.id) + "&saved=1" : "/groups?deleted=1";
  } catch { return t("shopGroups.invalid"); }
  revalidatePath("/", "layout");
  redirect(destination);
}
