import { Activity, CalendarDays, Radar, FolderTree, Tags, Images, History, LayoutDashboard, Package, Plus, Settings, Shirt, Trash2, Wand2, Crop, type LucideIcon } from "lucide-react";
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

export type NavGroup = {
  id: "main" | "catalog" | "system";
  /** Baslik yoksa grup basliksiz cizilir. */
  titleKey?: TranslationKey;
  /** Kenar cubugunun altina sabitlenir. */
  pinnedBottom?: boolean;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "main",
    items: [
      { label: "Ana sayfa", labelKey: "nav.items.home", href: "/", icon: LayoutDashboard },
      { label: "Yeni ürün", labelKey: "nav.items.newProduct", href: "/yeni-urun", icon: Plus, primary: true },
      { label: "İlanlar", labelKey: "nav.items.listings", href: "/listings", icon: Package },
    ],
  },
  {
    id: "catalog",
    titleKey: "nav.groups.catalog",
    items: [
      { label: "Bölümler", labelKey: "nav.items.sections", href: "/bolumler", icon: FolderTree },
      { label: "Niş takvimi", labelKey: "nav.items.seasons", href: "/bolumler/takvim", icon: CalendarDays },
      { label: "Niş bulucu", labelKey: "nav.items.niche", href: "/nisler", icon: Radar },
      { label: "Profiller", labelKey: "nav.items.profiles", href: "/profiles", icon: Shirt },
      { label: "Marka kataloğu", labelKey: "nav.items.brands", href: "/katalog/markalar", icon: Tags },
      { label: "Mockup şablonları", labelKey: "nav.items.blankMockups", href: "/bos-mockuplar", icon: Images },
      { label: "Mockup üret", labelKey: "nav.items.mockup", href: "/mockup", icon: Wand2 },
      { label: "Boşluk kırp", labelKey: "nav.items.imgtrim", href: "/katalog/kirp", icon: Crop },
    ],
  },
  {
    id: "system",
    titleKey: "nav.groups.system",
    pinnedBottom: true,
    items: [
      { label: "Sağlık ve senkron", labelKey: "nav.items.health", href: "/sistem/saglik", icon: Activity },
      { label: "Silinenler", labelKey: "nav.items.trash", href: "/silinenler", icon: Trash2 },
      { label: "Günlük", labelKey: "nav.items.log", href: "/gunluk", icon: History },
      { label: "Ayarlar", labelKey: "nav.items.settings", href: "/settings", icon: Settings },
    ],
  },
];

/** Tum ogeler duz liste (komut paleti vb.). */
export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

const matches = (pathname: string, href: string): boolean => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

/** En belirgin (en uzun) eslesen oge aktiftir: /bolumler/takvim acikken ust ogesi "Bolumler" vurgulanmaz. */
export function isNavActive(pathname: string, href: string): boolean {
  if (!matches(pathname, href)) return false;
  return !NAV_ITEMS.some((i) => i.href.length > href.length && matches(pathname, i.href));
}
