import { CalendarDays, Palette, TrendingUp, Crop, FolderTree, History, Images, Layers, LayoutDashboard, Lightbulb, Package, Plus, Radar, Settings, Shirt, Tags, Trash2, Upload, type LucideIcon } from "lucide-react";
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
  id: "main" | "list" | "designs" | "product" | "niche" | "studio" | "system";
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
      { label: "Sales", labelKey: "nav.items.sales", href: "/satislar", icon: TrendingUp },
    ],
  },
  {
    id: "designs",
    titleKey: "nav.sections.designs",
    items: [
      { label: "Designs", labelKey: "nav.items.designs", href: "/designs", icon: Images },
      { label: "Sections", labelKey: "nav.items.sections", href: "/bolumler", icon: FolderTree },
      { label: "Upload designs", labelKey: "nav.items.upload", href: "/tasarim-yukle", icon: Upload },
      { label: "Trim whitespace", labelKey: "nav.items.imgtrim", href: "/katalog/kirp", icon: Crop },
    ],
  },
  {
    id: "product",
    titleKey: "nav.sections.product",
    items: [
      { label: "Profiles", labelKey: "nav.items.profiles", href: "/profiles", icon: Shirt },
      { label: "Colors", labelKey: "nav.items.colors", href: "/renkler", icon: Palette },
      { label: "Catalog", labelKey: "nav.items.brands", href: "/katalog", icon: Tags },
      { label: "Mockup templates", labelKey: "nav.items.blankMockups", href: "/bos-mockuplar", icon: Images },
    ],
  },
  {
    id: "niche",
    titleKey: "nav.sections.niche",
    items: [
      { label: "Niche calendar", labelKey: "nav.items.seasons", href: "/bolumler/takvim", icon: CalendarDays },
      { label: "Niche finder", labelKey: "nav.items.niche", href: "/nisler", icon: Radar },
      { label: "Ideas", labelKey: "nav.items.ideas", href: "/fikirler", icon: Lightbulb },
    ],
  },
  {
    id: "studio",
    titleKey: "nav.sections.studio",
    items: [
      { label: "Sets & personalization", labelKey: "nav.items.specs", href: "/studyo/setler", icon: Layers },
    ],
  },
  {
    id: "system",
    titleKey: "nav.groups.account",
    pinnedBottom: true,
    items: [
      { label: "Trash", labelKey: "nav.items.trash", href: "/silinenler", icon: Trash2 },
      { label: "Activity log", labelKey: "nav.items.log", href: "/gunluk", icon: History },
      { label: "Settings", labelKey: "nav.items.settings", href: "/settings", icon: Settings },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = [
  ...NAV_GROUPS.flatMap((group) => group.items),
  { label: "Generate Listing", labelKey: "nav.items.newProduct", href: "/yeni-urun", icon: Plus },
];

const matches = (pathname: string, href: string): boolean => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

/** En belirgin (en uzun) eslesen oge aktiftir: /bolumler/takvim acikken ust ogesi "Bolumler" vurgulanmaz. */
export function isNavActive(pathname: string, href: string): boolean {
  if (!matches(pathname, href)) return false;
  return !NAV_ITEMS.some((i) => i.href.length > href.length && matches(pathname, i.href));
}
