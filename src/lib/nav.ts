import { CalendarDays, Palette, TrendingUp, Crop, Eraser, FolderTree, History, Images, Layers, LayoutDashboard, Lightbulb, MessageSquareText, PenTool, Package, Plus, Radar, Settings, Shirt, Sparkles, Tags, Trash2, Upload, type LucideIcon } from "lucide-react";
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
  id: "main" | "list" | "listing" | "studio" | "system";
  /** Baslik yoksa grup basliksiz ve kapanmaz cizilir. */
  titleKey?: TranslationKey;
  /** Kenar cubugunun altina sabitlenir; sol altta yukari acilan "Hesap" menusu olarak cizilir. */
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
    items: [{ label: "Ana sayfa", labelKey: "nav.items.home", href: "/", icon: LayoutDashboard }],
  },
  {
    id: "list",
    titleKey: "nav.groups.list",
    items: [
      { label: "Liste üret", labelKey: "nav.items.newProduct", href: "/yeni-urun", icon: Plus, primary: true },
      { label: "İlanlar", labelKey: "nav.items.listings", href: "/listings", icon: Package },
      { label: "Satışlar", labelKey: "nav.items.sales", href: "/satislar", icon: TrendingUp },
    ],
  },
  {
    id: "listing",
    titleKey: "nav.groups.listing",
    sections: [
      {
        id: "designs",
        titleKey: "nav.sections.designs",
        items: [
          { label: "Bölümler", labelKey: "nav.items.sections", href: "/bolumler", icon: FolderTree },
          { label: "Tasarım yükleme", labelKey: "nav.items.upload", href: "/tasarim-yukle", icon: Upload },
          { label: "Boşluk kırp", labelKey: "nav.items.imgtrim", href: "/katalog/kirp", icon: Crop },
        ],
      },
      {
        id: "product",
        titleKey: "nav.sections.product",
        items: [
          { label: "Profiller", labelKey: "nav.items.profiles", href: "/profiles", icon: Shirt },
          { label: "Renkler", labelKey: "nav.items.colors", href: "/renkler", icon: Palette },
          { label: "Katalog", labelKey: "nav.items.brands", href: "/katalog", icon: Tags },
          { label: "Mockup şablonları", labelKey: "nav.items.blankMockups", href: "/bos-mockuplar", icon: Images },
        ],
      },
    ],
  },
  {
    id: "studio",
    titleKey: "nav.groups.studio",
    sections: [
      {
        id: "niche",
        titleKey: "nav.sections.niche",
        items: [
          { label: "Niş takvimi", labelKey: "nav.items.seasons", href: "/bolumler/takvim", icon: CalendarDays },
          { label: "Niş bulucu", labelKey: "nav.items.niche", href: "/nisler", icon: Radar },
          { label: "Fikirler", labelKey: "nav.items.ideas", href: "/fikirler", icon: Lightbulb },
        ],
      },
      {
        id: "studio",
        titleKey: "nav.sections.studio",
        items: [
          { label: "Prompt üretici", labelKey: "nav.items.prompts", href: "/studyo/prompt", icon: MessageSquareText },
          { label: "Tasarım üret", labelKey: "nav.items.generate", href: "/studyo/uret", icon: Sparkles },
          { label: "Tasarım temizle", labelKey: "nav.items.clean", href: "/studyo/temizle", icon: Eraser },
        ],
      },
      {
        id: "personal",
        titleKey: "nav.sections.personal",
        items: [
          { label: "Set ve kişiselleştirme", labelKey: "nav.items.specs", href: "/studyo/setler", icon: Layers },
          { label: "Kişiselleştirme şablonları", labelKey: "nav.items.templates", href: "/studyo/sablonlar", icon: PenTool },
        ],
      },
    ],
  },
  {
    id: "system",
    titleKey: "nav.groups.account",
    pinnedBottom: true,
    items: [
      { label: "Silinenler", labelKey: "nav.items.trash", href: "/silinenler", icon: Trash2 },
      { label: "Günlük", labelKey: "nav.items.log", href: "/gunluk", icon: History },
      { label: "Ayarlar", labelKey: "nav.items.settings", href: "/settings", icon: Settings },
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
