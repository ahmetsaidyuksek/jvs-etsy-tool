"use client";

import { Badge } from "@/components/ui/badge";
import { useLocale, useT } from "@/lib/i18n/client";
import type { ListingState, SyncStatus } from "@/lib/listing-types";

export function StateBadge({ state }: { state: ListingState }) {
  const t = useT();
  return <Badge variant="outline">{t(`listings.state.${state}`)}</Badge>;
}

const SYNC_CLASSES: Record<SyncStatus, string> = {
  synced: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  dirty: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400",
  error: "border-transparent bg-destructive/15 text-destructive",
  local: "border-transparent bg-muted text-muted-foreground",
};

/** Senkron durumu. Hata durumunda hata metni title olarak gosterilir. */
export function SyncBadge({ status, error }: { status: SyncStatus; error?: string | null }) {
  const t = useT();
  return (
    <Badge variant="outline" className={SYNC_CLASSES[status]} title={status === "error" && error ? error : undefined}>
      {t(`listings.sync.${status}`)}
    </Badge>
  );
}

/** Son senkronda Etsy hicbir durumda bu ilani dondurmediyse gosterilir. */
export function MissingBadge({ at }: { at: Date | null }) {
  const t = useT();
  const locale = useLocale();
  if (!at) return null;
  return (
    <Badge
      variant="outline"
      className="border-transparent bg-destructive/15 text-destructive"
      title={t("listings.missing.title", { date: at.toLocaleDateString(locale) })}
    >
      {t("listings.missing.badge")}
    </Badge>
  );
}
