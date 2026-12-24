"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { getEtsy } from "@/lib/etsy";
import { selectedShop, refreshShopSections } from "@/lib/sections/remote";
import { mapDesignFolder } from "@/lib/sections/shop-binding";

export async function refreshSections(shopId: string) {
  await requireOwnerWorkspaceSession();
  const { workspaceId, shop } = await selectedShop(shopId);
  try {
    await refreshShopSections(workspaceId, shop, await getEtsy());
  } catch {
    redirect("/sections?failed=1");
  }
  revalidatePath("/sections");
  redirect("/sections");
}

export async function mapFolder(shopId: string, remoteId: string, unlink: boolean, data: FormData) {
  await requireOwnerWorkspaceSession();
  const folder = data.get("folder");
  if (typeof folder !== "string" || !folder || typeof shopId !== "string" || typeof remoteId !== "string" || typeof unlink !== "boolean") {
    redirect("/sections?failed=mapping");
  }
  try {
    await mapDesignFolder(shopId, folder, remoteId, unlink);
  } catch {
    redirect("/sections?failed=mapping");
  }
  revalidatePath("/designs");
  revalidatePath("/sections", "layout");
  redirect("/sections");
}
