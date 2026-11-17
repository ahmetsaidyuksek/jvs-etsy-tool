"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Link2, Link2Off, PlugZap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { disconnectDriveAction, testDriveAction } from "./actions";

const ERROR_MESSAGES: Record<string, string> = {
  config: "Google yapılandırması eksik (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI).",
  denied: "Google erişim izni verilmedi.",
  state: "Güvenlik doğrulaması başarısız oldu. Lütfen tekrar deneyin.",
  exchange: "Google ile bağlantı kurulamadı. Lütfen tekrar deneyin.",
  norefresh:
    "Google yenileme jetonu vermedi. myaccount.google.com/permissions adresinden bu uygulamanın erişimini kaldırın, sonra yeniden bağlanın.",
  scope: "Drive izni verilmedi. Bağlanırken Drive dosyaları iznini işaretlediğinizden emin olun.",
  folder: "Bağlandı ancak Drive'da kök klasör oluşturulamadı. 'Bağlantıyı test et' ile tekrar deneyin.",
};

type Props = {
  configured: boolean;
  connected: boolean;
  email: string | null;
  rootId: string | null;
  rootName: string | null;
  flash: { connected: boolean; error: string | null };
};

export function DriveCard({ configured, connected, email, rootId, rootName, flash }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const shown = useRef(false);

  // ?gconnected=1 / ?gerror=... bilgisini bir kez göster, sonra adresi temizle.
  useEffect(() => {
    if (shown.current) return;
    if (flash.connected) {
      shown.current = true;
      toast.success("Google Drive bağlandı.");
      router.replace("/settings");
    } else if (flash.error) {
      shown.current = true;
      toast.error(ERROR_MESSAGES[flash.error] ?? "Google bağlantısı sırasında bir hata oluştu.");
      router.replace("/settings");
    }
  }, [flash, router]);

  function test() {
    startTransition(async () => {
      const res = await testDriveAction();
      if (res.ok) toast.success(`Bağlantı başarılı. Kök klasör: ${res.data?.name}`);
      else toast.error(res.error);
    });
  }

  function disconnect() {
    startTransition(async () => {
      const res = await disconnectDriveAction();
      if (res.ok) toast.success("Google bağlantısı kesildi. Drive'daki dosyalarınız olduğu gibi kalır.");
      else toast.error(res.error);
    });
  }

  const status = !configured ? "Yapılandırılmadı" : connected ? "Bağlı" : "Bağlı değil";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Google Drive
          <Badge variant={connected ? "default" : "secondary"}>{status}</Badge>
        </CardTitle>
        <CardDescription>
          Yüklediğiniz tasarımlar kendi Google Drive hesabınızda saklanır. Uygulama yalnızca kendi oluşturduğu klasör ve
          dosyaları görür.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!configured ? (
          <div className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
            <p>Google ile bağlanmak için aşağıdaki ortam değişkenlerini ayarlayıp uygulamayı yeniden başlatın:</p>
            <ul className="list-inside list-disc text-muted-foreground">
              <li>
                <code>GOOGLE_CLIENT_ID</code> — OAuth istemci kimliği
              </li>
              <li>
                <code>GOOGLE_CLIENT_SECRET</code> — OAuth istemci sırrı
              </li>
              <li>
                <code>GOOGLE_REDIRECT_URI</code> — örn. <code>http://localhost:3000/api/google/callback</code>
              </li>
            </ul>
            <p className="text-muted-foreground">Adım adım anlatım için README&apos;deki &quot;Google Drive&quot; bölümüne bakın.</p>
          </div>
        ) : !connected ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              İzin yalnızca <span className="font-medium text-foreground">bu uygulamanın oluşturduğu</span> dosya ve klasörlerle
              sınırlıdır; Drive&apos;ınızdaki diğer dosyalara erişilmez. Bağlanınca Drive&apos;ınızın kökünde
              &quot;Etsy Tasarımları&quot; klasörü oluşturulur.
            </p>
            {/* Düz bağlantı: Next.js'in rotayı önceden yüklemesi istenmez. */}
            <a href="/api/google/connect" className={buttonVariants()}>
              <Link2 /> Google ile Bağlan
            </a>
          </div>
        ) : (
          <>
            <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted-foreground">Hesap</dt>
              <dd className="font-medium">{email ?? "—"}</dd>
              <dt className="text-muted-foreground">Kök klasör</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{rootName ?? "—"}</span>
                {rootId && (
                  <a
                    href={`https://drive.google.com/drive/folders/${rootId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                  >
                    Drive&apos;da aç <ExternalLink className="size-3.5" />
                  </a>
                )}
              </dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={test} disabled={pending}>
                <PlugZap /> Bağlantıyı test et
              </Button>
              <Button variant="outline" onClick={disconnect} disabled={pending}>
                <Link2Off /> Bağlantıyı kes
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Bağlantıyı kesmek Drive&apos;daki dosya ve klasörleri silmez; yalnızca uygulamanın erişimini kaldırır.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
