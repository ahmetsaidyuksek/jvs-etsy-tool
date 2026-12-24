"use client";

import Link from "@/components/ui/navigation-link";
import { usePathname } from "next/navigation";
import { useRouter } from "@/lib/ux/router";
import { ChevronUp, LogOut, PanelLeftClose, PanelLeftOpen, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/login/actions";
import { NAV_GROUPS, isNavActive, type NavGroup, type NavItem } from "@/lib/nav";
import { useT } from "@/lib/i18n/client";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const COLLAPSED_KEY = "sidebar-collapsed";

/** Masaustu menuyu daralt/genislet (yalnizca ikonlar). Durum <html data-sidebar> ve localStorage'da. */
function toggleCollapsed() {
  const el = document.documentElement;
  const collapsed = el.dataset.sidebar !== "collapsed";
  if (collapsed) el.dataset.sidebar = "collapsed";
  else delete el.dataset.sidebar;
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // yok say
  }
}

type SidebarNavProps = {
  onNavigate?: () => void;
  /** Masaustu kenar cubugu: daraltilmis kipte yalnizca ikonlar ve ipuclari. */
  desktop?: boolean;
};

function NavLink({ item, pathname, onNavigate, desktop }: { item: NavItem; pathname: string; onNavigate?: () => void; desktop: boolean }) {
  const t = useT();
  const isActive = isNavActive(pathname, item.href);
  const Icon = item.icon;
  const label = t(item.labelKey);

  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        desktop && "sb-collapsed:justify-center sb-collapsed:px-0",
        item.primary
          ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-xs hover:bg-sidebar-primary/90"
          : isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-sidebar-primary"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        item.primary && isActive && "ring-2 ring-sidebar-ring ring-offset-1 ring-offset-sidebar",
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className={cn("truncate", desktop && "sb-collapsed:sr-only")}>{label}</span>
    </Link>
  );
  if (!desktop) return link;
  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      {/* Ipucu yalnizca daraltilmis kipte gorunur. */}
      <TooltipContent side="right" className="hidden sb-collapsed:inline-flex">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** Sol alttaki "Account" dugmesi: Saglik ve senkron, Silinenler, Gunluk, Ayarlar ve Cikis yap YUKARI acilan menude. */
function AccountMenu({ group, pathname, onNavigate, desktop }: { group: NavGroup; pathname: string; onNavigate?: () => void; desktop: boolean }) {
  const t = useT();
  const router = useRouter();
  const active = group.items.some((i) => isNavActive(pathname, i.href));
  const label = group.titleKey ? t(group.titleKey) : "";
  return (
    <div className={cn("shrink-0 border-t border-sidebar-border bg-sidebar p-3", desktop && "sb-collapsed:px-2")}>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              title={desktop ? label : undefined}
              className={cn(
                "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors data-popup-open:bg-sidebar-accent",
                active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                desktop && "sb-collapsed:justify-center sb-collapsed:px-0",
              )}
              data-testid="sidebar-account"
            />
          }
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-sidebar-primary-foreground">
            <UserRound className="size-3.5" />
          </span>
          <span className={cn("flex-1 truncate text-left", desktop && "sb-collapsed:sr-only")}>{label}</span>
          <ChevronUp className={cn("size-4 shrink-0 text-muted-foreground", desktop && "sb-collapsed:hidden")} />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" sideOffset={6} className="w-60">
          {group.items.map((item) => {
            const Icon = item.icon;
            const on = isNavActive(pathname, item.href);
            return (
              <DropdownMenuItem
                key={item.href}
                className={cn("py-1.5", on && "bg-accent font-medium")}
                onClick={() => {
                  router.push(item.href);
                  onNavigate?.();
                }}
              >
                <Icon /> {t(item.labelKey)}
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" className="py-1.5" onClick={() => void logoutAction()} data-testid="sidebar-logout">
            <LogOut /> {t("header.logout")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function SidebarNav({ onNavigate, desktop = false }: SidebarNavProps) {
  const pathname = usePathname();
  const t = useT();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <nav className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3", desktop && "sb-collapsed:gap-2 sb-collapsed:px-2")}>
        {NAV_GROUPS.filter((group) => !group.pinnedBottom).map((group) => (
          <div key={group.id} className="flex flex-col gap-0.5">
            {group.titleKey && (
              <h2 className={cn("px-3 py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground", desktop && "sb-collapsed:sr-only")}>
                {t(group.titleKey)}
              </h2>
            )}
            {group.items.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} desktop={desktop} />
            ))}
          </div>
        ))}
      </nav>
      {NAV_GROUPS.filter((group) => group.pinnedBottom).map((group) => (
        <AccountMenu key={group.id} group={group} pathname={pathname} onNavigate={onNavigate} desktop={desktop} />
      ))}
    </div>
  );
}

/** Fixed left sidebar, visible on md and up. Daraltilabilir (yalnizca ikonlar). */
export function AppSidebar() {
  const t = useT();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-(--sidebar-w) flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4 sb-collapsed:h-auto sb-collapsed:flex-col sb-collapsed:px-0 sb-collapsed:py-2">
        <Link
          href="/"
          title={t("nav.items.home")}
          className="truncate rounded-md font-heading text-lg font-semibold hover:text-sidebar-primary focus-visible:ring-2 focus-visible:ring-sidebar-ring sb-collapsed:grid sb-collapsed:size-8 sb-collapsed:place-items-center"
        >
          <span className="sb-collapsed:sr-only">{t("app.name")}</span>
          <span aria-hidden className="hidden sb-collapsed:inline">{t("app.name").charAt(0)}</span>
        </Link>
        <button
          type="button"
          onClick={toggleCollapsed}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
          data-testid="sidebar-collapse"
        >
          <PanelLeftClose className="size-4 sb-collapsed:hidden" aria-hidden />
          <PanelLeftOpen className="hidden size-4 sb-collapsed:block" aria-hidden />
          <span className="sr-only sb-collapsed:hidden">{t("nav.collapse")}</span>
          <span className="sr-only hidden sb-collapsed:inline">{t("nav.expand")}</span>
        </button>
      </div>
      <SidebarNav desktop />
    </aside>
  );
}
