import Link from "@/components/ui/navigation-link";
import { Tags, Library, Store, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";

export async function WorkspaceLinks({hideShops=false}:{hideShops?:boolean}={}) {
  const {requireAccountSession}=await import("@/lib/auth");
  const {currentShopState}=await import("@/lib/etsy/shop-view");
  const {view}=await currentShopState(await requireAccountSession());
  const { t } = await getT();
  const links = [
    ...(hideShops?[]:[{ href: "/shops?view=manage", label: t("shops.manage"), icon: Store }]),
    { href: "/groups", label: t("shopGroups.title"), icon: Tags },
    { href: "/team", label: t("shopGroups.team"), icon: Users },
    { href: "/library", label: t("shopGroups.library"), icon: Library },
  ];
  return <nav className="flex flex-wrap gap-2" aria-label={t("shops.workspaceShops")}>
    {links.filter(item=>!(view.shared || view.lostShared) || ["/shops?view=manage","/groups"].includes(item.href)).map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={buttonVariants({ variant: "outline" })}>
      <Icon/>{label}
    </Link>)}
  </nav>;
}
