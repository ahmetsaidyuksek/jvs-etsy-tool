import Link from "next/link";
import { Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StateBadge, SyncBadge } from "@/components/listings/status-badges";
import { LOCK_LABELS } from "@/lib/profiles/propagate";
import type { LinkedListingItem } from "@/lib/profiles/propagate-service";
import type { ListingState } from "@/lib/listing-types";

/** Profil sayfasi: bu profilden uretilen ilanlar (SKU kodu, durum, kilit rozetleri, ilana baglanti). */
export function LinkedListings({ items }: { items: LinkedListingItem[] }) {
  return (
    <section className="space-y-3 rounded-xl border p-4" aria-labelledby="linked-listings-title" data-testid="linked-listings">
      <h2 id="linked-listings-title" className="text-lg font-semibold tracking-tight">
        Bağlı ilanlar ({items.length})
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Bu profilden henüz ilan üretilmedi.</p>
      ) : (
        <ul className="divide-y">
          {items.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
              <Link href={`/listings/${l.id}`} className="min-w-28 font-medium hover:underline">
                {l.label}
              </Link>
              <StateBadge state={l.state as ListingState} />
              <SyncBadge status={l.syncStatus} />
              {l.lockedGroups.map((g) => (
                <Badge key={g} variant="outline" className="border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400">
                  <Lock className="size-3" /> {LOCK_LABELS[g]}
                </Badge>
              ))}
              {l.differs && (
                <Badge variant="outline" className="border-transparent bg-primary/10 text-primary">
                  Profilden farklı
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
