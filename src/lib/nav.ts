import { Activity, BarChart3, Landmark, MessageSquareText, CalendarDays, Boxes, FolderTree, Tags, Printer, Images, History, LayoutDashboard, TrendingUp, Package, Plus, Settings, Shirt, Trash2, Wand2, Eraser, type LucideIcon } from "lucide-react";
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
  id: "main" | "catalog" | "sales" | "system";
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
      { label: "Sezon takvimi", labelKey: "nav.items.seasons", href: "/bolumler/takvim", icon: CalendarDays },
      { label: "Profiller", labelKey: "nav.items.profiles", href: "/profiles", icon: Shirt },
      { label: "Marka kataloğu", labelKey: "nav.items.brands", href: "/katalog/markalar", icon: Tags },
      { label: "Boş mockuplar", labelKey: "nav.items.blankMockups", href: "/bos-mockuplar", icon: Images },
      { label: "Mockup üret", labelKey: "nav.items.mockup", href: "/mockup", icon: Wand2 },
      { label: "Arka plan temizle", labelKey: "nav.items.bgclean", href: "/katalog/arka-plan", icon: Eraser },
    ],
  },
  {
    id: "sales",
    titleKey: "nav.groups.sales",
    items: [
      { label: "Satışlar", labelKey: "nav.items.sales", href: "/satislar", icon: TrendingUp },
      { label: "Baskı merkezi", labelKey: "nav.items.printCenter", href: "/satislar/baski", icon: Printer },
      { label: "Stok", labelKey: "nav.items.stock", href: "/satislar/stok", icon: Boxes },
      { label: "Performans", labelKey: "nav.items.performance", href: "/satislar/performans", icon: BarChart3 },
      { label: "Hesap hareketleri", labelKey: "nav.items.ledger", href: "/satislar/hesap", icon: Landmark },
      { label: "Yorumlar", labelKey: "nav.items.reviews", href: "/satislar/yorumlar", icon: MessageSquareText },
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

/** En belirgin (en uzun) eslesen oge aktiftir: /satislar/baski acikken ust ogesi "Satislar" vurgulanmaz. */
export function isNavActive(pathname: string, href: string): boolean {
  if (!matches(pathname, href)) return false;
  return !NAV_ITEMS.some((i) => i.href.length > href.length && matches(pathname, i.href));
}
