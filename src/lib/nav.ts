import { Activity, CalendarDays, Crop, Eraser, FolderTree, History, Images, Layers, LayoutDashboard, Lightbulb, PenTool, Package, Plus, Radar, Receipt, Settings, Shirt, Sparkles, Tags, Trash2, Upload, type LucideIcon } from "lucide-react";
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
  id: "main" | "list" | "listing" | "studio" | "system";
  /** Baslik yoksa grup basliksiz cizilir. */
  titleKey?: TranslationKey;
  /** Kenar cubugunun altina sabitlenir. */
  pinnedBottom?: boolean;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "main",
    items: [{ label: "Ana sayfa", labelKey: "nav.items.home", href: "/", icon: LayoutDashboard }],
  },
  {
    id: "list",
    titleKey: "nav.groups.list",
    items: [
      { label: "Liste üret", labelKey: "nav.items.newProduct", href: "/yeni-urun", icon: Plus, primary: true },
      { label: "İlanlar", labelKey: "nav.items.listings", href: "/listings", icon: Package },
    ],
  },
  {
    id: "listing",
    titleKey: "nav.groups.listing",
    items: [
      { label: "Bölümler", labelKey: "nav.items.sections", href: "/bolumler", icon: FolderTree },
      { label: "Tasarım yükleme", labelKey: "nav.items.upload", href: "/tasarim-yukle", icon: Upload },
      { label: "Profiller", labelKey: "nav.items.profiles", href: "/profiles", icon: Shirt },
      { label: "Katalog", labelKey: "nav.items.brands", href: "/katalog", icon: Tags },
      { label: "Mockup şablonları", labelKey: "nav.items.blankMockups", href: "/bos-mockuplar", icon: Images },
      { label: "Boşluk kırp", labelKey: "nav.items.imgtrim", href: "/katalog/kirp", icon: Crop },
    ],
  },
  {
    id: "studio",
    titleKey: "nav.groups.studio",
    items: [
      { label: "Niş takvimi", labelKey: "nav.items.seasons", href: "/bolumler/takvim", icon: CalendarDays },
      { label: "Niş bulucu", labelKey: "nav.items.niche", href: "/nisler", icon: Radar },
      { label: "Prompt üretici", labelKey: "nav.items.prompts", href: "/studyo/prompt", icon: Lightbulb },
      { label: "Tasarım üret", labelKey: "nav.items.generate", href: "/studyo/uret", icon: Sparkles },
      { label: "Tasarım temizle", labelKey: "nav.items.clean", href: "/studyo/temizle", icon: Eraser },
      { label: "Set ve kişiselleştirme", labelKey: "nav.items.specs", href: "/studyo/setler", icon: Layers },
      { label: "Kişiselleştirme şablonları", labelKey: "nav.items.templates", href: "/studyo/sablonlar", icon: PenTool },
      { label: "API fiyatları", labelKey: "nav.items.pricing", href: "/studyo/fiyatlar", icon: Receipt },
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
