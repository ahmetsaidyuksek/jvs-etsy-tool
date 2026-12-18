import { CalendarDays, Palette, TrendingUp, Crop, FolderTree, History, Images, Layers, LayoutDashboard, Lightbulb, Package, Plus, Radar, Settings, Shirt, Tags, Trash2, Upload, type LucideIcon } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n/types";

export type NavItem = {
  /** Turkce etiket (kaynak dil); gorunen metin icin `labelKey` cevrilir. */
  label: string;
  labelKey: TranslationKey;
  href: string;
  icon: LucideIcon;
  /** Ana eylem cagrisi: dolu vurgu stiliyle gosterilir. */
  primary?: boolean;
};

/** Grup icinde acilir-kapanir alt baslik. */
export type NavSection = {
  id: string;
  titleKey: TranslationKey;
  items: NavItem[];
};

export type NavGroup = {
  id: "main" | "list" | "designs" | "product" | "niche" | "studio" | "system";
  /** Baslik yoksa grup basliksiz ve kapanmaz cizilir. */
  titleKey?: TranslationKey;
  /** Kenar cubugunun altina sabitlenir; sol altta yukari acilan "Account" menusu olarak cizilir. */
  pinnedBottom?: boolean;
  /** Alt basliklar; varsa `items` bunlarin duz birlesimidir. */
  sections?: NavSection[];
  /** Gruptaki tum ogeler (alt basliklar dahil, sirasiyla). */
  items: NavItem[];
};

type GroupDef = Omit<NavGroup, "items"> & { items?: NavItem[] };

const GROUPS: GroupDef[] = [
  {
    id: "main",
    items: [{ label: "Home", labelKey: "nav.items.home", href: "/", icon: LayoutDashboard }],
  },
  // Sade menu: grup -> sayfa (alt baslik yok)
  {
    id: "list",
    titleKey: "nav.groups.list",
    items: [
      { label: "Create listings", labelKey: "nav.items.newProduct", href: "/yeni-urun", icon: Plus, primary: true },
      { label: "Listings", labelKey: "nav.items.listings", href: "/listings", icon: Package },
      { label: "Sales", labelKey: "nav.items.sales", href: "/satislar", icon: TrendingUp },
    ],
  },
  {
    id: "designs",
    titleKey: "nav.sections.designs",
    items: [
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

export const NAV_GROUPS: NavGroup[] = GROUPS.map((g) => ({ ...g, items: g.sections ? g.sections.flatMap((s) => s.items) : (g.items ?? []) }));

/** Tum ogeler duz liste (komut paleti vb.). */
export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

const matches = (pathname: string, href: string): boolean => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

/** En belirgin (en uzun) eslesen oge aktiftir: /bolumler/takvim acikken ust ogesi "Bolumler" vurgulanmaz. */
export function isNavActive(pathname: string, href: string): boolean {
  if (!matches(pathname, href)) return false;
  return !NAV_ITEMS.some((i) => i.href.length > href.length && matches(pathname, i.href));
}

/** Acik/kapali durum anahtari: grup `studio`, alt baslik `studio/niche`. */
export const navKey = (groupId: string, sectionId?: string): string => (sectionId ? `${groupId}/${sectionId}` : groupId);

/** Sayfanin bulundugu grup ve alt baslik anahtarlari (o sayfaya gelince acilir). */
export function activeNavKeys(pathname: string): string[] {
  for (const g of NAV_GROUPS) {
    for (const s of g.sections ?? []) if (s.items.some((i) => isNavActive(pathname, i.href))) return [navKey(g.id), navKey(g.id, s.id)];
    if (g.items.some((i) => isNavActive(pathname, i.href))) return [navKey(g.id)];
  }
  return [];
}
