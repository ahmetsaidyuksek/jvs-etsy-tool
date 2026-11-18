import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SyncAllButton } from "@/components/sync/sync-all-button";
import { SyncButton } from "@/components/sync/sync-button";

type Props = { etsyConnected: boolean; driveConnected: boolean };

export function SyncCard({ etsyConnected, driveConnected }: Props) {
  const etsyReason = etsyConnected ? null : "Etsy bağlı değil.";
  const driveReason = driveConnected ? null : "Google Drive bağlı değil.";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Senkron</CardTitle>
        <CardDescription>
          Her senkron önce &quot;ne değişecek&quot; listesini gösterir; onayınızdan sonra uygular. Drive&apos;da silinmiş dosyaların
          kayıtları (onayınızla, önceden seçili) veritabanından silinir; Drive ve Etsy&apos;de hiçbir şey silinmez; Etsy&apos;den içe aktarılan öğelere Etsy&apos;de yazılmaz.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-start gap-3">
        <SyncAllButton disabledReason={etsyReason ?? driveReason} />
        <SyncButton kind="sections-etsy" label="Bölümler ↔ Etsy" disabledReason={etsyReason} />
        <SyncButton kind="etsy-refs" label="Etsy kargo / iade / hazırlık" disabledReason={etsyReason} />
        <SyncButton kind="drive-folders" label="Drive klasörleri" disabledReason={driveReason} />
        <SyncButton kind="profile-blank-mockups" label="Boş mockuplar" disabledReason={driveReason} />
        <SyncButton kind="profile-media" label="Sabit fotoğraf / video" disabledReason={driveReason} />
        <SyncButton kind="designs" label="Tasarım dosyaları" disabledReason={driveReason} />
        <SyncButton kind="generated-mockups" label="Üretilen mockuplar" disabledReason={driveReason} />
      </CardContent>
    </Card>
  );
}
