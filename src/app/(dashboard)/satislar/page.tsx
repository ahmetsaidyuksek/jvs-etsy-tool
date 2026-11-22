import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber, formatUsdCents } from "@/components/dashboard/format";
import { PrintedCheckbox } from "@/components/sales/printed-checkbox";
import { SalesChart, type SalesPoint } from "@/components/sales/sales-chart";
import { SyncSalesButton } from "@/components/sales/sync-sales-button";
import { requireSession } from "@/lib/auth";
import { getFeeConfig } from "@/lib/settings";
import {
  DIMENSIONS,
  DIMENSION_LABELS,
  GROUPS,
  RANGE_PRESETS,
  breakdown,
  buildSeries,
  dayKey,
  parseBreakdownSort,
  parseDimension,
  dimensionLabel,
  variationNames,
  parseGroup,
  resolveRange,
  summarize,
  type Group,
} from "@/lib/sales/aggregate";
import { currentTimeMs, loadOpenItems, loadOrders, loadSalesMeta, loadUnsold, parsePrintFilter, PRINT_FILTERS } from "@/lib/sales/queries";
import { UNSOLD_WINDOWS, parseUnsoldDays } from "@/lib/sales/unsold";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

const VIEWS = [
  { id: "ciro", label: "Ciro ve kâr" },
  { id: "top", label: "En çok satanlar" },
  { id: "siparis", label: "Sipariş listesi" },
  { id: "satmayan", label: "Satmayanlar" },
] as const;
type ViewId = (typeof VIEWS)[number]["id"];

const GROUP_LABELS: Record<Group, string> = { day: "Günlük", week: "Haftalık", month: "Aylık" };
const PRINT_LABELS = { unprinted: "Basılmamış", printed: "Basılmış", all: "Tümü" } as const;
const dateFmt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dateTimeFmt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function buildHref(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `/satislar?${s}` : "/satislar";
}

function Pills<T extends string>({ items, active, hrefFor }: { items: readonly { id: T; label: string }[]; active: T; hrefFor: (id: T) => string }) {
  return (
    <nav className="inline-flex flex-wrap gap-1 rounded-lg border p-1">
      {items.map((it) => (
        <Link
          key={it.id}
          href={hrefFor(it.id)}
          aria-current={it.id === active ? "page" : undefined}
          className={buttonVariants({ variant: it.id === active ? "default" : "ghost", size: "sm" })}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "negative" }) {
  return (
    <Card size="sm">
      <CardContent className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className={cn("text-xl font-semibold tabular-nums tracking-tight", tone === "negative" && "text-destructive")}>{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function labelOf(key: string, group: Group): string {
  if (group === "month") return key;
  const d = new Date(`${key}T00:00:00Z`);
  const s = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
  return group === "week" ? `${s} haftası` : s;
}

async function SalesContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  // Veritabani ve saat her istekte okunur.
  await connection();
  await requireSession();
  const sp = await searchParams;
  const get = (k: string) => first(sp[k]);
  const view: ViewId = VIEWS.some((v) => v.id === get("view")) ? (get("view") as ViewId) : "ciro";
  const now = currentTimeMs();
  const meta = await loadSalesMeta();

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Satışlar</h1>
        <p className="text-sm text-muted-foreground">
          {meta.lastSyncAt ? `Son senkron: ${dateTimeFmt.format(meta.lastSyncAt)} (UTC) · ${formatNumber(meta.receiptCount)} sipariş` : "Henüz senkronlanmadı."} Etsy&apos;den yalnızca okunur; alıcı ad/adres bilgisi saklanmaz.
        </p>
      </div>
      <SyncSalesButton />
    </div>
  );

  if (meta.receiptCount === 0) {
    return (
      <div className="space-y-6">
        {header}
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Henüz sipariş verisi yok. &quot;Satışları senkron et&quot; ile son 365 günün siparişlerini alın (Etsy bağlı olmalı).
        </p>
      </div>
    );
  }

  const keep = {
    range: get("range"),
    from: get("from"),
    to: get("to"),
    group: get("group"),
    dim: get("dim"),
    sort: get("sort"),
    print: get("print"),
    unsold: get("unsold"),
  };
  const tabs = (
    <Pills items={VIEWS} active={view} hrefFor={(id) => buildHref({ ...keep, view: id })} />
  );

  if (view === "siparis") {
    const filter = parsePrintFilter(get("print"));
    const items = await loadOpenItems(filter);
    const totalQty = items.reduce((s, i) => s + i.quantity, 0);
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        <Card>
          <CardHeader>
            <CardTitle>Açık siparişler (gönderilmemiş)</CardTitle>
            <CardDescription>
              {formatNumber(items.length)} kalem, {formatNumber(totalQty)} adet. &quot;Basıldı&quot; işareti yalnızca bu uygulamada tutulur; Etsy&apos;ye gönderilmez.
            </CardDescription>
            <div className="pt-2">
              <Pills
                items={PRINT_FILTERS.map((id) => ({ id, label: PRINT_LABELS[id] }))}
                active={filter}
                hrefFor={(id) => buildHref({ view: "siparis", print: id })}
              />
            </div>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Bu filtrede kalem yok.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Basıldı</TableHead>
                    <TableHead>Tarih</TableHead>
                    <TableHead>Sipariş</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Tasarım</TableHead>
                    <TableHead>Profil</TableHead>
                    <TableHead>Renk</TableHead>
                    <TableHead>Beden</TableHead>
                    <TableHead className="text-right">Adet</TableHead>
                    <TableHead>Kişiselleştirme</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((i) => (
                    <TableRow key={i.transactionId} className={i.printed ? "text-muted-foreground" : undefined}>
                      <TableCell>
                        <PrintedCheckbox transactionId={i.transactionId} printed={i.printed} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{dateFmt.format(i.createdAt)}</TableCell>
                      <TableCell>
                        <a
                          href={`https://www.etsy.com/your/orders/sold?order_id=${encodeURIComponent(i.receiptId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 tabular-nums hover:underline"
                        >
                          {i.receiptId}
                          <ExternalLink className="size-3" aria-hidden />
                        </a>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{i.skuCode ?? (i.sku || "—")}</TableCell>
                      <TableCell>{i.designNumber ?? "—"}</TableCell>
                      <TableCell>{i.profileName ?? "—"}</TableCell>
                      <TableCell>{i.color ?? "—"}</TableCell>
                      <TableCell>{i.size ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.quantity}</TableCell>
                      <TableCell className="max-w-64 whitespace-normal break-words">{i.personalization ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (view === "satmayan") {
    const days = parseUnsoldDays(get("unsold"));
    const { listings, skus } = await loadUnsold(days, now);
    const coverageShort = meta.firstReceiptAt != null && now - meta.firstReceiptAt.getTime() < days * 86_400_000 * 0.9;
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        <Pills
          items={UNSOLD_WINDOWS.map((d) => ({ id: String(d), label: `${d} gün` }))}
          active={String(days)}
          hrefFor={(id) => buildHref({ view: "satmayan", unsold: id })}
        />
        {coverageShort && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            Yerel sipariş verisi {dateFmt.format(meta.firstReceiptAt!)} tarihinden başlıyor; seçili dönemin tamamını kapsamıyor olabilir.
          </p>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Son {days} günde satmayan SKU&apos;lar ({formatNumber(skus.length)})</CardTitle>
            <CardDescription>En az bir aktif ilanı olan ama hiç satışı olmayan SKU&apos;lar. Yaş: en eski aktif ilanından bugüne.</CardDescription>
          </CardHeader>
          <CardContent>
            {skus.length === 0 ? (
              <p className="text-sm text-muted-foreground">Yok.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Bölüm</TableHead>
                    <TableHead className="text-right">Aktif ilan</TableHead>
                    <TableHead className="text-right">Yaş (gün)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {skus.map((s) => (
                    <TableRow key={s.skuCode}>
                      <TableCell className="font-medium">{s.skuCode}</TableCell>
                      <TableCell>{s.sectionName ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.listingCount}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(s.ageDays)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Satmayan aktif ilanlar ({formatNumber(listings.length)})</CardTitle>
            <CardDescription>Uygulamada oluşturulan ve Etsy&apos;den içe aktarılan aktif ilanlar.</CardDescription>
          </CardHeader>
          <CardContent>
            {listings.length === 0 ? (
              <p className="text-sm text-muted-foreground">Yok.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>İlan</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Bölüm</TableHead>
                    <TableHead className="text-right">Yaş (gün)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {listings.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="max-w-96 whitespace-normal">
                        <Link href={`/listings/${l.id}`} className="hover:underline">
                          {l.title}
                        </Link>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{l.sku ?? l.skuCode ?? "—"}</TableCell>
                      <TableCell>{l.sectionName ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNumber(l.ageDays)}
                        {l.ageDays < days && (
                          <Badge variant="secondary" className="ml-2">
                            yeni
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ciro + top: tarih araligi
  const range = resolveRange({ range: get("range"), from: get("from"), to: get("to") }, now);
  const group = parseGroup(get("group"));
  const [orders, fees] = await Promise.all([loadOrders(range.fromMs, range.toMs), getFeeConfig()]);

  const rangeItems = [
    ...RANGE_PRESETS.map((d) => ({ id: String(d), label: `${d} gün` })),
    { id: "custom", label: "Özel" },
  ];
  const activeRange = range.preset ? String(range.preset) : "custom";
  const rangeBar = (
    <div className="flex flex-wrap items-end gap-3">
      <Pills items={rangeItems} active={activeRange} hrefFor={(id) => buildHref({ ...keep, view, range: id === "custom" ? "custom" : id, from: id === "custom" ? dayKey(range.fromMs) : undefined, to: id === "custom" ? dayKey(range.toMs - 86_400_000) : undefined })} />
      <form action="/satislar" className="flex flex-wrap items-end gap-2 text-sm">
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="range" value="custom" />
        {keep.group && <input type="hidden" name="group" value={keep.group} />}
        {keep.dim && <input type="hidden" name="dim" value={keep.dim} />}
        {keep.sort && <input type="hidden" name="sort" value={keep.sort} />}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Başlangıç
          <input type="date" name="from" defaultValue={dayKey(range.fromMs)} className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Bitiş
          <input type="date" name="to" defaultValue={dayKey(range.toMs - 86_400_000)} className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" />
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Uygula
        </button>
      </form>
    </div>
  );

  if (view === "top") {
    const dim = parseDimension(get("dim"));
    const sort = parseBreakdownSort(get("sort"));
    const rows = breakdown(orders, dim, sort);
    const sortLink = (s: "quantity" | "revenue") => buildHref({ ...keep, view: "top", dim, sort: s });
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        {rangeBar}
        <Pills
          items={[
            ...DIMENSIONS.map((d) => ({ id: d as string, label: DIMENSION_LABELS[d] })),
            ...variationNames(orders)
              .filter((n) => !["color", "size", "renk", "beden"].includes(n.toLowerCase()))
              .map((n) => ({ id: `var:${n}`, label: n })),
          ]}
          active={dim}
          hrefFor={(id) => buildHref({ ...keep, view: "top", dim: id })}
        />
        <Card>
          <CardHeader>
            <CardTitle>En çok satanlar: {dimensionLabel(dim)}</CardTitle>
            <CardDescription>
              {dateFmt.format(new Date(range.fromMs))} – {dateFmt.format(new Date(range.toMs - 1))}. Ciro yalnızca kalem tutarlarıdır (kargo/indirim hariç). Eşleşmeyenler &quot;Bilinmiyor&quot; altında toplanır.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Bu aralıkta satış yok.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{dimensionLabel(dim)}</TableHead>
                    <TableHead className="text-right">
                      <Link href={sortLink("quantity")} className={cn("hover:underline", sort === "quantity" && "font-semibold text-foreground")}>
                        Adet {sort === "quantity" ? "↓" : ""}
                      </Link>
                    </TableHead>
                    <TableHead className="text-right">
                      <Link href={sortLink("revenue")} className={cn("hover:underline", sort === "revenue" && "font-semibold text-foreground")}>
                        Ciro {sort === "revenue" ? "↓" : ""}
                      </Link>
                    </TableHead>
                    <TableHead className="text-right">Sipariş</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.slice(0, 200).map((r) => (
                    <TableRow key={r.key}>
                      <TableCell className="font-medium">{r.key}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(r.quantity)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatUsdCents(r.revenueCents)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(r.orders)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const totals = summarize(orders, fees);
  const series = buildSeries(orders, range, group, fees);
  const chart: SalesPoint[] = series.map((p) => ({
    label: labelOf(p.key, group),
    revenue: p.revenueCents / 100,
    profit: p.profitCents / 100,
    orders: p.orders,
  }));
  const margin = totals.revenueCents > 0 ? (totals.profitCents / totals.revenueCents) * 100 : 0;

  return (
    <div className="space-y-6">
      {header}
      {tabs}
      {rangeBar}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Sipariş" value={formatNumber(totals.orders)} />
        <Stat label="Ürün adedi" value={formatNumber(totals.items)} />
        <Stat label="Ciro" value={formatUsdCents(totals.revenueCents)} hint="kalemler − indirim + kargo" />
        <Stat label="Tahmini Etsy ücretleri" value={formatUsdCents(totals.feesCents)} hint="Ayarlar > Etsy Ücretleri" />
        <Stat
          label="Tahmini üretim maliyeti"
          value={formatUsdCents(totals.costCents)}
          hint={totals.unknownCostItems > 0 ? `${formatNumber(totals.unknownCostItems)} kalemde maliyet bilinmiyor` : undefined}
        />
        <Stat
          label="Tahmini net kâr"
          value={formatUsdCents(totals.profitCents)}
          hint={`%${margin.toFixed(1)} marj`}
          tone={totals.profitCents < 0 ? "negative" : undefined}
        />
      </div>
      {totals.unknownCostItems > 0 && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {formatNumber(totals.unknownCostItems)} kalem için üretim maliyeti bulunamadı (ilan bir profille eşleşmiyor ya da profilde maliyet tanımlı değil); net kâr bu kalemler maliyetsiz hesaplandı, olduğundan yüksek olabilir.
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Ciro ve tahmini net kâr</CardTitle>
          <div className="pt-2">
            <Pills
              items={GROUPS.map((g) => ({ id: g, label: GROUP_LABELS[g] }))}
              active={group}
              hrefFor={(id) => buildHref({ ...keep, view: "ciro", group: id })}
            />
          </div>
        </CardHeader>
        <CardContent>
          <SalesChart data={chart} />
        </CardContent>
      </Card>
    </div>
  );
}

function SalesSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export default function SalesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px]">
      <Suspense fallback={<SalesSkeleton />}>
        <SalesContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
