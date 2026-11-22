import { Activity, FolderTree, Images, History, LayoutDashboard, TrendingUp, Package, Plus, Settings, Sheet, Shirt, Trash2, Wand2, type LucideIcon } from "lucide-react";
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
  id: "main" | "listings" | "catalog" | "sales" | "system";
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
      { label: "Yeni ürün", labelKey: "nav.items.newProduct", href: "/tasarim-yukle", icon: Plus, primary: true },
    ],
  },
  {
    id: "listings",
    titleKey: "nav.groups.listings",
    items: [
      { label: "Listelemeler", labelKey: "nav.items.listings", href: "/listings", icon: Package },
      { label: "Toplu düzenle", labelKey: "nav.items.bulk", href: "/bulk", icon: Sheet },
    ],
  },
  {
    id: "catalog",
    titleKey: "nav.groups.catalog",
    items: [
      { label: "Bölümler", labelKey: "nav.items.sections", href: "/bolumler", icon: FolderTree },
      { label: "Profiller", labelKey: "nav.items.profiles", href: "/profiles", icon: Shirt },
      { label: "Boş mockuplar", labelKey: "nav.items.blankMockups", href: "/bos-mockuplar", icon: Images },
      { label: "Mockup üret", labelKey: "nav.items.mockup", href: "/mockup", icon: Wand2 },
    ],
  },
  {
    id: "sales",
    titleKey: "nav.groups.sales",
    items: [{ label: "Satışlar", labelKey: "nav.items.sales", href: "/satislar", icon: TrendingUp }],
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

export function isNavActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
