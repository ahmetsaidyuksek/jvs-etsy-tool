import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
          Her senkron önce &quot;ne değişecek&quot; listesini gösterir; onayınızdan sonra uygular. Hiçbir şey kalıcı olarak
          silinmez; Etsy&apos;den içe aktarılan öğelere Etsy&apos;de yazılmaz.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-start gap-3">
        <SyncButton kind="sections-etsy" label="Bölümler ↔ Etsy" disabledReason={etsyReason} />
        <SyncButton kind="etsy-refs" label="Etsy kargo / iade / hazırlık" disabledReason={etsyReason} />
        <SyncButton kind="drive-folders" label="Drive klasörleri" disabledReason={driveReason} />
      </CardContent>
    </Card>
  );
}
