import { FolderTree, Images, History, LayoutDashboard, TrendingUp, Package, Settings, Sheet, Shirt, Trash2, Upload, Wand2, type LucideIcon } from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { label: "Panel", href: "/", icon: LayoutDashboard },
  { label: "Satışlar", href: "/satislar", icon: TrendingUp },
  { label: "Listelemeler", href: "/listings", icon: Package },
  { label: "Toplu Düzenle", href: "/bulk", icon: Sheet },
  { label: "Mockup", href: "/mockup", icon: Wand2 },
  { label: "Profiller", href: "/profiles", icon: Shirt },
  { label: "Boş Mockuplar", href: "/bos-mockuplar", icon: Images },
  { label: "Bölümler", href: "/bolumler", icon: FolderTree },
  { label: "Tasarım Yükle", href: "/tasarim-yukle", icon: Upload },
  { label: "Silinenler", href: "/silinenler", icon: Trash2 },
  { label: "Günlük", href: "/gunluk", icon: History },
  { label: "Ayarlar", href: "/settings", icon: Settings },
];
