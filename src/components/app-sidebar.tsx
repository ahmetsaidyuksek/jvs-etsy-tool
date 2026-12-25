"use client";

import Link from "@/components/ui/navigation-link";
import { usePathname, useSearchParams } from "next/navigation";
import { ShopSwitcher, type ShopMenuEntry, type SwitcherOptions } from "@/components/shop-switcher";
import { FolderCog, Library, Users, Store, HardDrive, Truck, Lock, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_GROUPS, isNavActive, type NavGroup, type NavItem } from "@/lib/nav";
import { useT } from "@/lib/i18n/client";
import { accessiblePath } from "@/lib/auth/policy";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";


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
  switcher: SwitcherOptions;
  shops: ShopMenuEntry[];
  selectedId: string | null;
  legacyBusiness?: boolean;
  isolated?: boolean;
  onNavigate?: () => void;
  /** Masaustu kenar cubugu: daraltilmis kipte yalnizca ikonlar ve ipuclari. */
  desktop?: boolean;
};

function NavLink({ item, pathname, onNavigate, desktop, disabled=false }: { item: NavItem; pathname: string; onNavigate?: () => void; desktop: boolean; disabled?:boolean }) {
  const t = useT();
  const params=useSearchParams();
  const section=pathname==="/settings" && params.get("tab")==="drive" ? "/settings?tab=drive"
    : pathname==="/library" && params.get("view")==="CatalogSupplier" ? "/library?view=CatalogSupplier" : null;
  const isActive = section ? item.href===section : isNavActive(pathname, item.href.split(/[?#]/)[0]) && !item.href.includes("?view=") && !item.href.includes("?tab=") && !item.href.includes("#");
  const Icon = item.icon;
  const label = t(item.labelKey);

  if(disabled)return <span aria-disabled="true" title={t("shopViews.unavailable")} className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground/60 cursor-not-allowed",desktop&&"sb-collapsed:justify-center sb-collapsed:px-0")}><Icon className="size-4 shrink-0"/><span className={cn("flex-1 truncate",desktop&&"sb-collapsed:sr-only")}>{label}</span><Lock className={cn("size-3",desktop&&"sb-collapsed:hidden")}/></span>;
  const link = (
    <Link
      data-slot="sidebar-link"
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

export function SidebarNav({ switcher, shops, selectedId, legacyBusiness=false, onNavigate, desktop = false }: SidebarNavProps) {
  const pathname = usePathname();
  const t = useT();
  const single = selectedId !== null && selectedId !== "all";
  const group = switcher.groups.find(g => g.id === switcher.groupId);
  const items = NAV_GROUPS.flatMap(g => g.items);
  const byPath = (path: string) => items.find(i => i.href === path)!;
  const upper = [byPath("/"), byPath("/listings"), byPath("/sales")];
  if (single || legacyBusiness) upper.push(byPath("/sections"), byPath("/designs"), byPath("/profiles"),
    byPath("/mockup-templates"), { ...byPath("/settings"), labelKey: "shopGroups.shopSettings" });
  else if (group) upper.push({ href: "/groups?id=" + encodeURIComponent(group.id), label: "Group Settings", labelKey: "shopGroups.settings", icon: FolderCog });
  const allowed=switcher.allowed;
  const team:NavItem={ href: "/team", label: "Team", labelKey: "shopGroups.team", icon: Users };
  const workspace:NavItem={ href: "/workspace", label: "Workspace", labelKey: "shops.workspaceShops", icon: Store };
  const shopTools=[byPath("/activity"),byPath("/trash")];
  const groups: NavGroup[] = switcher.overview ? [
    {id:"main",items:[{...byPath("/"),href:"/managed?owner="+switcher.overview.key},workspace]},
  ] : allowed ? [
    {id:"main",items:[...upper,byPath("/catalog")].filter(item=>allowed.includes(item.href))},
    {id:"system",items:allowed.includes("/team")?[workspace,team]:[workspace]},
    {id:"list",items:shopTools.filter(item=>allowed.includes(item.href))},
  ] : [
    { id:"main", items:upper },
    { id:"system", items:[workspace,team] },
    { id: "product", titleKey: "shopGroups.resources", items: [
      byPath("/catalog"), byPath("/colors"),
      { href: "/library?view=CatalogSupplier", label: "Suppliers & Partners", labelKey: "shopGroups.partners", icon: Truck },
      { href: "/library", label: "Shared Library", labelKey: "shopGroups.library", icon: Library },
      { href: "/settings?tab=drive", label: "Google Drive", labelKey: "shopGroups.drive", icon: HardDrive },
    ]},
    { id:"list", items:[...shopTools,...(!single&&!legacyBusiness&&accessiblePath("/settings",selectedId,legacyBusiness)?[byPath("/settings")]:[])] },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ShopSwitcher {...switcher} shops={shops} selectedId={selectedId} desktop={desktop} onNavigate={onNavigate}/>
      <nav className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3", desktop && "sb-collapsed:gap-2 sb-collapsed:px-2")}>
        {groups.filter(group=>group.items.length).map((group) => (
          <div key={group.id} className={cn("flex flex-col gap-0.5",group.id !== "main" && "border-t pt-2",group.id === "list" && "mt-auto")}>
            {group.titleKey && (
              <h2 className={cn("px-3 py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground", desktop && "sb-collapsed:sr-only")}>
                {t(group.titleKey)}
              </h2>
            )}
            {group.items.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} desktop={desktop} disabled={!allowed && !accessiblePath(item.href.split(/[?#]/)[0], selectedId, legacyBusiness)}/>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}

/** Fixed left sidebar, visible on md and up. Daraltilabilir (yalnizca ikonlar). */
export function AppSidebar({switcher,shops,selectedId,legacyBusiness=true,isolated=false}:{switcher:SwitcherOptions;shops:ShopMenuEntry[];selectedId:string|null;legacyBusiness?:boolean;isolated?:boolean}) {
  const t = useT();
  return (
    <aside data-slot="app-sidebar" className="fixed inset-y-0 left-0 z-30 hidden w-(--sidebar-w) flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
      <div data-slot="sidebar-brand" className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4 sb-collapsed:h-auto sb-collapsed:flex-col sb-collapsed:px-0 sb-collapsed:py-2">
        <Link
          href={switcher.overview?"/managed?owner="+switcher.overview.key:isolated?"/shops":"/"}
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
      <SidebarNav switcher={switcher} shops={shops} selectedId={selectedId} legacyBusiness={legacyBusiness} isolated={isolated} desktop />
    </aside>
  );
}
