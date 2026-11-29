"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/login/actions";
import { NAV_GROUPS, isNavActive, type NavItem } from "@/lib/nav";
import { useT } from "@/lib/i18n/client";

type SidebarNavProps = {
  onNavigate?: () => void;
};

function NavLink({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate?: () => void }) {
  const t = useT();
  const isActive = isNavActive(pathname, item.href);
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        item.primary
          ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-xs hover:bg-sidebar-primary/90"
          : isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-sidebar-primary"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        item.primary && isActive && "ring-2 ring-sidebar-ring ring-offset-1 ring-offset-sidebar",
      )}
    >
      <Icon className="size-4 shrink-0" />
      {t(item.labelKey)}
    </Link>
  );
}

/** Navigation links with active-route highlighting. Shared by desktop sidebar and mobile sheet. */
export function SidebarNav({ onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const t = useT();

  return (
    <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
      {NAV_GROUPS.map((group) => (
        <div key={group.id} className={cn("flex flex-col gap-1", group.pinnedBottom && "mt-auto")}>
          {group.titleKey ? (
            <p className="px-3 pb-0.5 text-xs font-medium text-muted-foreground">{t(group.titleKey)}</p>
          ) : null}
          {group.items.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
          ))}
          {group.id === "system" && (
            <form action={logoutAction}>
              <button
                type="submit"
                className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                data-testid="sidebar-logout"
              >
                <LogOut className="size-4 shrink-0" />
                {t("header.logout")}
              </button>
            </form>
          )}
        </div>
      ))}
    </nav>
  );
}

/** Fixed left sidebar, visible on md and up. */
export function AppSidebar() {
  const t = useT();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
      <div className="flex h-14 shrink-0 items-center border-b px-4">
        <span className="font-heading text-lg font-semibold">{t("app.name")}</span>
      </div>
      <SidebarNav />
    </aside>
  );
}
