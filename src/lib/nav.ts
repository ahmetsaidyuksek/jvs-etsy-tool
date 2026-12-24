import { Palette, TrendingUp, FolderTree, History, Images, LayoutDashboard, Package, Plus, Settings, Shirt, Tags, Trash2, type LucideIcon } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n/types";

export type NavItem = {
  label: string;
  labelKey: TranslationKey;
  href: string;
  icon: LucideIcon;
  /** Ana eylem cagrisi: dolu vurgu stiliyle gosterilir. */
  primary?: boolean;
};

export type NavGroup = {
  id: "main" | "list" | "designs" | "product" | "system";
  titleKey?: TranslationKey;
  pinnedBottom?: boolean;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "main",
    items: [{ label: "Dashboard", labelKey: "nav.items.home", href: "/", icon: LayoutDashboard }],
  },
  {
    id: "list",
    items: [
      { label: "Listings", labelKey: "nav.items.listings", href: "/listings", icon: Package },
      { label: "Sales", labelKey: "nav.items.sales", href: "/sales", icon: TrendingUp },
    ],
  },
  {
    id: "designs",
    titleKey: "nav.sections.designs",
    items: [
      { label: "Designs", labelKey: "nav.items.designs", href: "/designs", icon: Images },
      { label: "Sections", labelKey: "nav.items.sections", href: "/sections", icon: FolderTree },
    ],
  },
  {
    id: "product",
    titleKey: "nav.sections.product",
    items: [
      { label: "Profiles", labelKey: "nav.items.profiles", href: "/profiles", icon: Shirt },
      { label: "Colors", labelKey: "nav.items.colors", href: "/colors", icon: Palette },
      { label: "Catalog", labelKey: "nav.items.brands", href: "/catalog", icon: Tags },
      { label: "Mockup templates", labelKey: "nav.items.blankMockups", href: "/mockup-templates", icon: Images },
    ],
  },
  {
    id: "system",
    titleKey: "nav.groups.account",
    pinnedBottom: true,
    items: [
      { label: "Trash", labelKey: "nav.items.trash", href: "/trash", icon: Trash2 },
      { label: "Activity log", labelKey: "nav.items.log", href: "/activity", icon: History },
      { label: "Settings", labelKey: "nav.items.settings", href: "/settings", icon: Settings },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = [
  ...NAV_GROUPS.flatMap((group) => group.items),
  { label: "Generate Listing", labelKey: "nav.items.newProduct", href: "/new-product", icon: Plus },
];

const matches = (pathname: string, href: string): boolean => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

/** The longest matching active menu route wins. */
export function isNavActive(pathname: string, href: string): boolean {
  if (!matches(pathname, href)) return false;
  return !NAV_ITEMS.some((i) => i.href.length > href.length && matches(pathname, i.href));
}
