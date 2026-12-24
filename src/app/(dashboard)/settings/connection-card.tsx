"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useEffect, useRef } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { Link2, Link2Off, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import { WORKSPACE_SHOP_ERROR_KEYS } from "@/lib/workspace";
import { disconnectAction, testConnectionAction } from "./actions";

const ERROR_KEYS = { config: "st.conn.errConfig", denied: "st.conn.errDenied", state: "st.conn.errState", exchange: "st.conn.errExchange", ...WORKSPACE_SHOP_ERROR_KEYS } as const;

type Props = {
  recordId: string|null;
  connected: boolean;
  shopName: string | null;
  shopId: string | null;
  boundShopId: string | null;
  expiresAtLabel: string | null;
  flash: { connected: boolean; error: string | null };
};

export function ConnectionCard({ recordId, connected, shopName, shopId, boundShopId, expiresAtLabel, flash }: Props) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const shown = useRef(false);

  // ?connected=1 / ?error=... bilgisini bir kez goster, sonra adresi temizle.
  useEffect(() => {
    if (shown.current) return;
    if (flash.connected) {
      shown.current = true;
      toast.success(t("st.conn.okToast"));
      router.replace("/settings");
    } else if (flash.error) {
      shown.current = true;
      toast.error(t(ERROR_KEYS[flash.error as keyof typeof ERROR_KEYS] ?? "st.conn.errGeneric"));
      router.replace("/settings");
    }
  }, [flash, router, t]);

  function disconnect() {
    startTransition(async () => {
      const res = await disconnectAction(recordId);
      if (res.ok) toast.success(t("st.conn.disconnected"));
      else toast.error(res.error);
    });
  }

  function test() {
    startTransition(async () => {
      const res = await testConnectionAction(recordId);
      if (res.ok) toast.success(t("st.conn.testOk", { id: res.data?.userId ?? "" }));
      else toast.error(res.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("st.conn.title")}</CardTitle>
        <CardDescription>{t("st.conn.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={connected ? "default" : "secondary"}>{connected ? t("st.conn.connected") : t("st.conn.notConnected")}</Badge>
          {connected && (
            <span className="text-muted-foreground">
              {shopName ?? t("st.conn.shop")}
              {shopId ? ` (#${shopId})` : ""}
              {expiresAtLabel ? t("st.conn.token", { date: expiresAtLabel }) : ""}
            </span>
          )}
        </div>

        <p className="text-sm text-muted-foreground">{boundShopId ? t("st.conn.workspaceBound", { id: boundShopId }) : t("st.conn.workspaceUnbound")}</p>
        <div className="flex flex-wrap gap-2">
          {connected ? (
            <>
              <Button variant="outline" onClick={test} disabled={pending}>
                <PlugZap /> {t("st.conn.test")}
              </Button>
              <Button variant="destructive" onClick={disconnect} disabled={pending}>
                <Link2Off /> {t("st.conn.disconnect")}
              </Button>
            </>
          ) : (
            <Button render={<a href={recordId?"/api/etsy/connect?mode=manage&shop="+encodeURIComponent(recordId):"/api/etsy/connect"} />} nativeButton={false}>
              <Link2 /> {t("st.conn.connect")}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
