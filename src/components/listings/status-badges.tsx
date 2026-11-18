import { Badge } from "@/components/ui/badge";
import { LISTING_STATE_LABELS, SYNC_STATUS_LABELS } from "@/lib/etsy/options";
import type { ListingState, SyncStatus } from "@/lib/listing-types";

export function StateBadge({ state }: { state: ListingState }) {
  return <Badge variant="outline">{LISTING_STATE_LABELS[state]}</Badge>;
}

const SYNC_CLASSES: Record<SyncStatus, string> = {
  synced: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  dirty: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400",
  error: "border-transparent bg-destructive/15 text-destructive",
  local: "border-transparent bg-muted text-muted-foreground",
};

/** Senkron durumu. Hata durumunda hata metni title olarak gosterilir. */
export function SyncBadge({ status, error }: { status: SyncStatus; error?: string | null }) {
  return (
    <Badge
      variant="outline"
      className={SYNC_CLASSES[status]}
      title={status === "error" && error ? error : undefined}
    >
      {SYNC_STATUS_LABELS[status]}
    </Badge>
  );
}

/** Son senkronda Etsy hicbir durumda bu ilani dondurmediyse gosterilir. */
export function MissingBadge({ at }: { at: Date | null }) {
  if (!at) return null;
  return (
    <Badge
      variant="outline"
      className="border-transparent bg-destructive/15 text-destructive"
      title={`Son senkronda Etsy'de bulunamadı (${at.toLocaleDateString("tr-TR")}). Yerel kayıt silinmedi.`}
    >
      Etsy&apos;de yok
    </Badge>
  );
}
