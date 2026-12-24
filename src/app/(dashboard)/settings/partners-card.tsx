"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";

import { ExternalLink, RefreshCw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { EtsyProductionPartner } from "@/lib/etsy/types";
import { useT } from "@/lib/i18n/client";

export function PartnersCard({ partners, connected, loadError }: {
  partners: EtsyProductionPartner[];
  connected: boolean;
  loadError: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Card data-testid="partners-you-work-with">
      <CardHeader>
        <CardTitle>{t("st.production.partnersTab")}</CardTitle>
        <CardDescription>{t("st.production.partnersDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <a className={buttonVariants({ variant: "outline" })} href="https://www.etsy.com/your/shops/me/production-partners" target="_blank" rel="noopener noreferrer">
            <ExternalLink /> {t("st.production.manageOnEtsy")}
          </a>
          <Button variant="outline" disabled={!connected || pending} onClick={() => start(() => router.refresh())}>
            <RefreshCw className={pending ? "animate-spin" : undefined} /> {t("st.production.refresh")}
          </Button>
        </div>
        {!connected && <p className="text-sm text-muted-foreground">{t("st.defaults.connectFirst")}</p>}
        {loadError && <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{t("st.defaults.loadError", { error: loadError })}</p>}
        {connected && !loadError && (partners.length === 0 ? <p className="text-sm text-muted-foreground">{t("st.defaults.noPartners")}</p> :
          <ul className="divide-y rounded-lg border" data-testid="production-partner-list">
            {partners.map((partner) => (
              <li key={partner.production_partner_id} className="flex items-center justify-between gap-3 p-3">
                <div>
                  <p className="font-medium">{partner.partner_name}</p>
                  {partner.location && <p className="text-sm text-muted-foreground">{partner.location}</p>}
                </div>
                <span className="text-xs tabular-nums text-muted-foreground">#{partner.production_partner_id}</span>
              </li>
            ))}
          </ul>)}
        <p className="text-sm text-muted-foreground">{t("st.production.partnerHint")}</p>
      </CardContent>
    </Card>
  );
}
