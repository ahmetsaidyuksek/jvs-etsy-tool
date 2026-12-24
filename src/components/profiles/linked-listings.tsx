"use client";

import Link from "@/components/ui/navigation-link";
import { Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StateBadge, SyncBadge } from "@/components/listings/status-badges";
import { useT } from "@/lib/i18n/client";
import type { LinkedListingItem } from "@/lib/profiles/propagate-service";
import type { ListingState } from "@/lib/listing-types";

/** Profil sayfası: bu profilden üretilen ilanlar (SKU kodu, durum, kilit rozetleri, ilana bağlantı). Başlıktaki "bağlı ilan" bağlantısı bunu pencerede açar. */
export function LinkedListings({ items }: { items: LinkedListingItem[] }) {
  const t = useT();
  return (
    <section className="space-y-3" aria-labelledby="linked-listings-title" data-testid="linked-listings">
      <h2 id="linked-listings-title" className="sr-only">
        {t("profiles.linked.title", { count: items.length })}
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("profiles.linked.empty")}</p>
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
                  <Lock className="size-3" /> {t(g === "pricing" ? "profiles.linked.lockPricing" : "profiles.linked.lockMedia")}
                </Badge>
              ))}
              {l.differs && (
                <Badge variant="outline" className="border-transparent bg-primary/10 text-primary">
                  {t("profiles.linked.differs")}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
