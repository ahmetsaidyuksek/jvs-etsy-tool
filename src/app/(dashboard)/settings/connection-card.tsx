"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Link2, Link2Off, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { disconnectAction, testConnectionAction } from "./actions";

const ERROR_MESSAGES: Record<string, string> = {
  config: "Etsy yapılandırması eksik (ETSY_API_KEY / ETSY_REDIRECT_URI).",
  denied: "Etsy erişim izni verilmedi.",
  state: "Güvenlik doğrulaması başarısız oldu. Lütfen tekrar deneyin.",
  exchange: "Etsy ile bağlantı kurulamadı. Lütfen tekrar deneyin.",
};

type Props = {
  connected: boolean;
  shopName: string | null;
  shopId: string | null;
  expiresAtLabel: string | null;
  flash: { connected: boolean; error: string | null };
};

export function ConnectionCard({ connected, shopName, shopId, expiresAtLabel, flash }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const shown = useRef(false);

  // ?connected=1 / ?error=... bilgisini bir kez goster, sonra adresi temizle.
  useEffect(() => {
    if (shown.current) return;
    if (flash.connected) {
      shown.current = true;
      toast.success("Etsy hesabı bağlandı.");
      router.replace("/settings");
    } else if (flash.error) {
      shown.current = true;
      toast.error(ERROR_MESSAGES[flash.error] ?? "Etsy bağlantısı sırasında bir hata oluştu.");
      router.replace("/settings");
    }
  }, [flash, router]);

  function disconnect() {
    startTransition(async () => {
      const res = await disconnectAction();
      if (res.ok) toast.success("Bağlantı kesildi.");
      else toast.error(res.error);
    });
  }

  function test() {
    startTransition(async () => {
      const res = await testConnectionAction();
      if (res.ok) toast.success(`Bağlantı başarılı (kullanıcı no: ${res.data?.userId}).`);
      else toast.error(res.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Etsy Bağlantısı</CardTitle>
        <CardDescription>İlanları Etsy mağazanızla senkronize etmek için hesabınızı bağlayın.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={connected ? "default" : "secondary"}>{connected ? "Bağlı" : "Bağlı değil"}</Badge>
          {connected && (
            <span className="text-muted-foreground">
              {shopName ?? "Mağaza"}
              {shopId ? ` (#${shopId})` : ""}
              {expiresAtLabel ? ` · Token geçerlilik: ${expiresAtLabel}` : ""}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {connected ? (
            <>
              <Button variant="outline" onClick={test} disabled={pending}>
                <PlugZap /> Bağlantıyı Test Et
              </Button>
              <Button variant="destructive" onClick={disconnect} disabled={pending}>
                <Link2Off /> Bağlantıyı Kes
              </Button>
            </>
          ) : (
            <Button render={<a href="/api/etsy/connect" />} nativeButton={false}>
              <Link2 /> Etsy&apos;ye Bağlan
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
