"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LISTING_STATE_LABELS, SYNC_STATUS_LABELS } from "@/lib/etsy/options";
import { LISTING_ORIGINS, LISTING_ORIGIN_LABELS, LISTING_STATES, SYNC_STATUSES } from "@/lib/listing-types";

const ALL = "all";
const SEARCH_DEBOUNCE_MS = 300;

type FilterState = { q: string; state: string; sync: string; origin: string; ads: string; missing: string; ready: string };

/** URL sorgu dizgisi. Varsayilan degerler (bos arama, "Tumu") yazilmaz. */
function buildQuery(f: FilterState): string {
  const params = new URLSearchParams();
  const q = f.q.trim();
  if (q) params.set("q", q);
  if (f.state !== ALL) params.set("state", f.state);
  if (f.sync !== ALL) params.set("sync", f.sync);
  if (f.origin !== ALL) params.set("origin", f.origin);
  if (f.ads !== ALL) params.set("ads", f.ads);
  if (f.missing !== ALL) params.set("missing", f.missing);
  if (f.ready !== ALL) params.set("ready", f.ready);
  const qs = params.toString();
  return qs ? `/listings?${qs}` : "/listings";
}

const STATE_ITEMS = [{ value: ALL, label: "Tümü" }, ...LISTING_STATES.map((s) => ({ value: s, label: LISTING_STATE_LABELS[s] }))];
const SYNC_ITEMS = [{ value: ALL, label: "Tümü" }, ...SYNC_STATUSES.map((s) => ({ value: s, label: SYNC_STATUS_LABELS[s] }))];

const ORIGIN_ITEMS = [
  { value: ALL, label: "Kaynak: Tümü" },
  ...LISTING_ORIGINS.map((o) => ({ value: o, label: `Kaynak: ${LISTING_ORIGIN_LABELS[o]}` })),
];

const ADS_ITEMS = [
  { value: ALL, label: "Ads: Tümü" },
  { value: "on", label: "Ads: Açık" },
  { value: "off", label: "Ads: Kapalı" },
];

const MISSING_ITEMS = [
  { value: ALL, label: "Etsy: Tümü" },
  { value: "1", label: "Etsy'de yok" },
];

const READY_ITEMS = [
  { value: ALL, label: "Hazırlık: Tümü" },
  { value: "errors", label: "Sorunlular" },
  { value: "warnings", label: "Uyarılı" },
];

export function ListingsFilters({
  initialQ,
  initialState,
  initialSync,
  initialOrigin,
  initialAds,
  initialMissing,
  initialReady,
}: {
  initialQ: string;
  initialState: string;
  initialSync: string;
  initialOrigin: string;
  initialAds: string;
  initialMissing: string;
  initialReady: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQ);
  const [state, setState] = useState(initialState);
  const [sync, setSync] = useState(initialSync);
  const [origin, setOrigin] = useState(initialOrigin);
  const [ads, setAds] = useState(initialAds);
  const [missing, setMissing] = useState(initialMissing);
  const [ready, setReady] = useState(initialReady);

  // Arama kutusu: yazma durduktan sonra URL'i gunceller (sayfa 1'e doner)
  useEffect(() => {
    if (q.trim() === initialQ.trim()) return;
    const t = setTimeout(() => {
      router.replace(buildQuery({ q, state, sync, origin, ads, missing, ready }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
    // Yalnizca arama metni degistiginde zamanlayici kurulur
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  function changeFilter(next: Partial<FilterState>) {
    const merged: FilterState = { q, state, sync, origin, ads, missing, ready, ...next };
    if (next.state !== undefined) setState(next.state);
    if (next.sync !== undefined) setSync(next.sync);
    if (next.origin !== undefined) setOrigin(next.origin);
    if (next.ads !== undefined) setAds(next.ads);
    if (next.missing !== undefined) setMissing(next.missing);
    if (next.ready !== undefined) setReady(next.ready);
    router.replace(buildQuery(merged));
  }

  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_10rem_10rem_10rem_9rem_9rem_10rem]">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Ara"
          className="pl-8"
          placeholder="Başlık, SKU veya Etsy numarası ara"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <Select value={state} onValueChange={(v) => v && changeFilter({ state: String(v) })} items={STATE_ITEMS}>
        <SelectTrigger aria-label="Durum filtresi" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {STATE_ITEMS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={sync} onValueChange={(v) => v && changeFilter({ sync: String(v) })} items={SYNC_ITEMS}>
        <SelectTrigger aria-label="Senkron filtresi" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {SYNC_ITEMS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={origin} onValueChange={(v) => v && changeFilter({ origin: String(v) })} items={ORIGIN_ITEMS}>
        <SelectTrigger aria-label="Kaynak filtresi" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {ORIGIN_ITEMS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={ads} onValueChange={(v) => v && changeFilter({ ads: String(v) })} items={ADS_ITEMS}>
        <SelectTrigger aria-label="Ads filtresi" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {ADS_ITEMS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={missing} onValueChange={(v) => v && changeFilter({ missing: String(v) })} items={MISSING_ITEMS}>
        <SelectTrigger aria-label="Etsy'de yok filtresi" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {MISSING_ITEMS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={ready} onValueChange={(v) => v && changeFilter({ ready: String(v) })} items={READY_ITEMS}>
        <SelectTrigger aria-label="Yayına hazırlık filtresi" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {READY_ITEMS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
