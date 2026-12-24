import Link from "@/components/ui/navigation-link";
import { FolderTree, Library, Store, Users, ClipboardList } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";

export async function WorkspaceLinks() {
  const { t } = await getT();
  const links = [
    { href: "/shops?view=manage", label: t("shops.manage"), icon: Store },
    { href: "/groups", label: t("shopGroups.title"), icon: FolderTree },
    { href: "/team", label: t("shopGroups.team"), icon: Users },
    { href: "/assigned", label: t("shopGroups.assigned"), icon: ClipboardList },
    { href: "/library", label: t("shopGroups.library"), icon: Library },
  ];
  return <nav className="flex flex-wrap gap-2" aria-label={t("shops.workspaceShops")}>
    {links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={buttonVariants({ variant: "outline" })}>
      <Icon/>{label}
    </Link>)}
  </nav>;
}
