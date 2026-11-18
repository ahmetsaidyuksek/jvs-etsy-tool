"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { importListingsAction } from "./actions";

export function ImportCard({ disabled }: { disabled: boolean }) {
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const res = await importListingsAction();
      if (res.ok && res.data) {
        toast.success(`İçe aktarma tamamlandı: ${res.data.created} yeni, ${res.data.updated} güncellenen, ${res.data.appStatusUpdated} uygulama ilanının durumu yenilendi, ${res.data.missing} Etsy'de bulunamadı.`);
      } else if (!res.ok) {
        toast.error(res.error);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Etsy&apos;den İçe Aktar</CardTitle>
        <CardDescription>
          Etsy mağazanızdaki tüm ilanları (aktif, taslak, pasif, tükenen, süresi dolan) okur. Aktarılmış ilanlar
          Etsy&apos;deki haliyle güncellenir; uygulamada oluşturulan ilanların içeriğine dokunulmaz, yalnızca Etsy durumu yenilenir.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={run} disabled={pending || disabled}>
          <Download /> {pending ? "İçe aktarılıyor..." : "İlanları İçe Aktar"}
        </Button>
        {disabled && <p className="mt-2 text-sm text-muted-foreground">Önce Etsy hesabını bağlayın.</p>}
      </CardContent>
    </Card>
  );
}
