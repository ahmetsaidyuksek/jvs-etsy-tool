import { NAV_ITEMS } from "@/lib/nav";
import { createT, type TFunction } from "@/lib/i18n/translate";
import { tr } from "@/lib/i18n/dictionaries/tr";
import type { StaticEntry } from "./normalize";

/** Sayfa girdileri: gezinme ogelerinin cevrilmis adlari (Turkce etiket de aranabilir). */
export function buildPageEntries(t: TFunction): StaticEntry[] {
  return NAV_ITEMS.map((n) => ({
    id: `page:${n.href}`,
    group: "page" as const,
    title: t(n.labelKey),
    href: n.href,
    keywords: n.href === "/sistem/saglik" ? [n.label, t("palette.keywords.health")] : [n.label],
  }));
}

export function buildActionEntries(t: TFunction): StaticEntry[] {
  return [
    { id: "action:upload", group: "action", title: t("palette.actions.upload"), href: "/tasarim-yukle", keywords: [t("palette.keywords.upload")] },
    { id: "action:mockup", group: "action", title: t("palette.actions.mockup"), href: "/yeni-urun?step=mockup", keywords: [t("palette.keywords.mockup")] },
    { id: "action:sync-all", group: "action", title: t("palette.actions.syncAll"), href: "/listings", keywords: [t("palette.keywords.syncAll")] },
  ];
}

/** Sunucu tarafi arama icin Turkce (kaynak dil) girdiler; istemci kendi dilindeki girdileri ayrica eslestirir. */
export const STATIC_ENTRIES: StaticEntry[] = [...buildActionEntries(createT(tr)), ...buildPageEntries(createT(tr))];
