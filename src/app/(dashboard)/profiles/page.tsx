import { HeaderCheck, RowCheck, SelectionProvider } from "@/components/trash/selection";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ProfileRowActions } from "@/components/profiles/profile-row-actions";
import { ProfilesToolbar } from "@/components/profiles/profiles-toolbar";
import { cellProfit } from "@/lib/profiles/matrix";
import { listCells, productCount } from "@/lib/variations/combos";
import { modelProductCap } from "@/lib/variations/limits";
import { listProfiles } from "@/lib/repositories/profiles";
import { getFeeConfig } from "@/lib/settings";

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

async function ProfilesContent() {
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const [profiles, fees] = await Promise.all([listProfiles(), getFeeConfig()]);

  if (profiles.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
        <p className="font-medium">Henüz profil yok.</p>
        <p className="text-sm text-muted-foreground">
          Profil; yeniden kullanılabilir bir taslak ilan şablonudur: açıklama, beden × renk fiyatları, kişiselleştirme ve Etsy ayarları.
        </p>
        <Link href="/profiles/new" className={buttonVariants()}>
          <Plus /> Yeni Profil
        </Link>
      </div>
    );
  }

  return (
    <SelectionProvider kind="profile" noun="profil">
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8">
              <HeaderCheck ids={profiles.map((p) => p.id)} />
            </TableHead>
            <TableHead>Ad</TableHead>
            <TableHead>Fiyat</TableHead>
            <TableHead className="text-right">Beden</TableHead>
            <TableHead>Renkler</TableHead>
            <TableHead className="text-right">Ürün</TableHead>
            <TableHead>Marj</TableHead>
            <TableHead className="text-right">İlan</TableHead>
            <TableHead>Durum</TableHead>
            <TableHead className="w-12">
              <span className="sr-only">İşlemler</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {profiles.map((p) => {
            const cells = listCells(p.variationModel, { priceCents: p.price, costCents: p.baseCostCents });
            const prices = cells.map((c) => c.priceCents);
            const min = Math.min(...prices);
            const max = Math.max(...prices);
            const light = p.colors.filter((c) => c.shade === "light").length;
            const dark = p.colors.length - light;
            const margins = cells
              .map((c) => cellProfit(c, p.buyerShippingCents, fees)?.marginPct)
              .filter((m): m is number => m != null);
            const margin = margins.length ? { min: Math.min(...margins), max: Math.max(...margins) } : null;
            const products = productCount(p.variationModel.variations);
            return (
              <TableRow key={p.id}>
                <TableCell>
                  <RowCheck id={p.id} label={p.name} />
                </TableCell>
                <TableCell>
                  <Link href={`/profiles/${p.id}`} className="font-medium hover:underline">
                    {p.name}
                  </Link>
                </TableCell>
                <TableCell className="tabular-nums">{min === max ? usd(min) : `${usd(min)}–${usd(max)}`}</TableCell>
                <TableCell className="text-right tabular-nums">{p.sizes.length}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">
                  {p.colors.length === 0 ? "—" : `${light} açık / ${dark} koyu`}
                </TableCell>
                <TableCell className={`text-right tabular-nums ${products > modelProductCap(p.variationModel) ? "text-destructive" : ""}`}>{products}</TableCell>
                <TableCell className="tabular-nums">
                  {margin
                    ? `${margin.min.toFixed(0)}%${Math.round(margin.min) === Math.round(margin.max) ? "" : `–${margin.max.toFixed(0)}%`}`
                    : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{p.listingCount}</TableCell>
                <TableCell>
                  <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? "Aktif" : "Pasif"}</Badge>
                </TableCell>
                <TableCell>
                  <ProfileRowActions id={p.id} name={p.name} listingCount={p.listingCount} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
    </SelectionProvider>
  );
}

function ProfilesSkeleton() {
  return <Skeleton className="h-72 w-full" />;
}

export default function ProfilesPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Profiller</h1>
          <p className="text-muted-foreground">Taslak ilan şablonları: açıklama, beden × renk fiyatları, kişiselleştirme ve Etsy ayarları.</p>
        </div>
        <ProfilesToolbar />
      </div>
      <Suspense fallback={<ProfilesSkeleton />}>
        <ProfilesContent />
      </Suspense>
    </div>
  );
}
