import { NAV_ITEMS } from "@/lib/nav";
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";
import type { StaticEntry } from "./normalize";

/** Sayfa girdileri: gezinme ogelerinin cevrilmis adlari (Turkce etiket de aranabilir). */
export function buildPageEntries(t: TFunction): StaticEntry[] {
  return NAV_ITEMS.map((n) => ({
    id: `page:${n.href}`,
    group: "page" as const,
    title: t(n.labelKey),
    href: n.href,
    keywords: n.href === "/settings" ? [n.label, t("palette.keywords.health")] : [n.label],
  }));
}

export function buildActionEntries(t: TFunction): StaticEntry[] {
  return [
    { id: "action:upload", group: "action", title: t("palette.actions.upload"), href: "/designs?view=upload", keywords: [t("palette.keywords.upload")] },
    { id: "action:mockup", group: "action", title: t("palette.actions.mockup"), href: "/new-product?step=mockup", keywords: [t("palette.keywords.mockup")] },
    { id: "action:sync-all", group: "action", title: t("palette.actions.syncAll"), href: "/listings", keywords: [t("palette.keywords.syncAll")] },
  ];
}

// Use the same English labels for server and client search.
export const STATIC_ENTRIES: StaticEntry[] = [...buildActionEntries(DEFAULT_T), ...buildPageEntries(DEFAULT_T)];
