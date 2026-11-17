import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SyncButton } from "@/components/designs/sync-button";
import { isDriveConfigured } from "@/lib/drive/client";
import { listNiches } from "@/lib/repositories/niches";
import { getDriveRoot } from "@/lib/settings";

function formatDate(d: Date): string {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(d);
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{text}</p>
      <Link href="/settings" className={buttonVariants()}>
        Ayarlar&apos;a git
      </Link>
    </div>
  );
}

async function NichesContent() {
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const configured = isDriveConfigured();
  const [root, niches] = await Promise.all([getDriveRoot(), listNiches()]);

  if (!configured && niches.length === 0) {
    return (
      <EmptyState
        title="Google Drive bağlı değil."
        text="Tasarımlarınızı görmek için Ayarlar'dan Google Drive servis hesabını yapılandırın ve kök klasörü seçin."
      />
    );
  }

  if (niches.length === 0) {
    return root ? (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
        <p className="font-medium">Henüz niş yok.</p>
        <p className="max-w-md text-sm text-muted-foreground">
          Kök klasörünüzdeki (<span className="font-medium">{root.name ?? root.id}</span>) alt klasörler niş olarak içe aktarılır.
        </p>
        <SyncButton label="Drive'dan senkronize et" variant="default" />
      </div>
    ) : (
      <EmptyState title="Drive kök klasörü seçilmedi." text="Ayarlar'da tasarım klasörünüzün bağlantısını kaydedin, sonra senkronize edin." />
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Niş</TableHead>
            <TableHead className="text-right">Tasarım</TableHead>
            <TableHead>Mürekkep</TableHead>
            <TableHead>Son senkronizasyon</TableHead>
            <TableHead className="w-44">
              <span className="sr-only">İşlemler</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {niches.map((n) => (
            <TableRow key={n.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Link href={`/niches/${n.id}`} className="font-medium hover:underline">
                    {n.name}
                  </Link>
                  {!n.isActive && <Badge variant="secondary">Pasif</Badge>}
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums">{n.designCount}</TableCell>
              <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                {n.designCount === 0 ? "—" : `${n.lightCount} açık / ${n.darkCount} koyu / ${n.anyCount} her ikisi`}
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {n.lastSyncedAt ? formatDate(n.lastSyncedAt) : "Hiç"}
              </TableCell>
              <TableCell className="text-right">
                <SyncButton nicheId={n.id} label="Senkronize et" size="sm" disabled={!configured || !n.isActive} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

async function NichesToolbar() {
  await connection();
  const [configured, root] = [isDriveConfigured(), await getDriveRoot()];
  return <SyncButton label="Drive'dan senkronize et" variant="default" disabled={!configured || !root} />;
}

export default function NichesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Nişler</h1>
          <p className="text-muted-foreground">Google Drive alt klasörlerinden gelen konular ve tasarımları.</p>
        </div>
        <Suspense fallback={null}>
          <NichesToolbar />
        </Suspense>
      </div>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <NichesContent />
      </Suspense>
    </div>
  );
}
