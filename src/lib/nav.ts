import { FolderTree, LayoutDashboard, Package, Settings, Sheet, Shirt, Wand2, type LucideIcon } from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { label: "Panel", href: "/", icon: LayoutDashboard },
  { label: "Listelemeler", href: "/listings", icon: Package },
  { label: "Toplu Düzenle", href: "/bulk", icon: Sheet },
  { label: "Mockup", href: "/mockup", icon: Wand2 },
  { label: "Profiller", href: "/profiles", icon: Shirt },
  { label: "Nişler", href: "/niches", icon: FolderTree },
  { label: "Ayarlar", href: "/settings", icon: Settings },
];
