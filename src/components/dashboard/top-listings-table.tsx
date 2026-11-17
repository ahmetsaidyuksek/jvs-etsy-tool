import { ImageIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber, formatUsdCents } from "@/components/dashboard/format";
import type { ShopStats } from "@/lib/etsy/stats";

export function TopListingsTable({ listings }: { listings: ShopStats["topListings"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>En iyi ilanlar</CardTitle>
        <CardDescription>Seçilen dönemde gelire göre ilk 10 ilan</CardDescription>
      </CardHeader>
      <CardContent>
        {listings.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Bu dönemde sipariş yok.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">Görsel</TableHead>
                  <TableHead>Başlık</TableHead>
                  <TableHead className="text-right">Satış</TableHead>
                  <TableHead className="text-right">Gelir</TableHead>
                  <TableHead className="text-right">Görüntülenme</TableHead>
                  <TableHead className="text-right">Favori</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listings.map((l) => (
                  <TableRow key={l.listingId}>
                    <TableCell>
                      {l.imageUrl ? (
                        /* Harici gorseller (Etsy CDN) icin next/image yerine duz img */
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={l.imageUrl} alt="" width={40} height={40} className="size-10 rounded-md bg-muted object-cover" />
                      ) : (
                        <div className="flex size-10 items-center justify-center rounded-md bg-muted text-muted-foreground">
                          <ImageIcon className="size-4" />
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[12rem] sm:max-w-md">
                      <span className="block truncate font-medium" title={l.title}>
                        {l.title}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(l.sold)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatUsdCents(l.revenueCents)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(l.views)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(l.favorites)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
