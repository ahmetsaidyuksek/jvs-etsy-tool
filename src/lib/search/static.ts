import { NAV_ITEMS } from "@/lib/nav";
import type { StaticEntry } from "./normalize";

export const PAGE_ENTRIES: StaticEntry[] = NAV_ITEMS.map((n) => ({ id: `page:${n.href}`, group: "page" as const, title: n.label, href: n.href }));

export const ACTION_ENTRIES: StaticEntry[] = [
  { id: "action:upload", group: "action", title: "Tasarım Yükle", href: "/tasarim-yukle", keywords: ["yukle", "yeni tasarim", "upload"] },
  { id: "action:mockup", group: "action", title: "Mockup üret", href: "/mockup", keywords: ["mockup uret", "taslak", "gorsel"] },
  { id: "action:sync-all", group: "action", title: "Tüm listeleri senkron et", href: "/listings", keywords: ["senkron", "etsy", "sync", "listeleri guncelle"] },
];

export const STATIC_ENTRIES: StaticEntry[] = [...ACTION_ENTRIES, ...PAGE_ENTRIES];
