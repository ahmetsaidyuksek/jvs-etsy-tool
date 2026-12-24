"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Flame, Loader2, Newspaper, RefreshCw, Search, TextSearch } from "lucide-react";
import { analyzeSearchBarAction, getNewsAction, getTrendsAction } from "@/app/(dashboard)/niches/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLocale, useT } from "@/lib/i18n/client";
import { INTL_TAGS } from "@/lib/i18n/config";
import type { NewsItem, SearchAnalysis, TrendItem } from "@/lib/niche/pulse";

const when = (d: string | null, tag: string) => {
  if (!d) return "";
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? "" : new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeStyle: "short" }).format(t);
};

function NewsList({ items }: { items: NewsItem[] }) {
  const locale = useLocale();
  return (
    <ul className="space-y-1.5">
      {items.map((n, i) => (
        <li key={i} className="text-sm">
          <a href={n.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 hover:underline">
            <span>{n.title}</span>
            <ExternalLink className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
          </a>
          <span className="block text-xs text-muted-foreground">{[n.source, when(n.published, INTL_TAGS[locale])].filter(Boolean).join(" · ")}</span>
        </li>
      ))}
    </ul>
  );
}

/** ABD gunluk arama trendleri + her trendin haberleri; trendden Etsy aramasi ve arama cubugu analizi. */
export function TrendsPanel({ onSearch, onAnalyze }: { onSearch: (kw: string) => void; onAnalyze: (kw: string) => void }) {
  const t = useT();
  const [items, setItems] = useState<TrendItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    const r = await getTrendsAction();
    setBusy(false);
    if (r.ok) setItems(r.data);
    else setError(r.error);
  }, []);
  useEffect(() => {
    const h = setTimeout(() => void load(), 0);
    return () => clearTimeout(h);
  }, [load]);
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Flame className="size-4 text-orange-500" /> {t("nichePulse.trends.title")}
          </CardTitle>
          <CardDescription>{t("nichePulse.trends.hint")}</CardDescription>
        </div>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void load()}>
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} {t("nichePulse.refresh")}
        </Button>
      </CardHeader>
      <CardContent>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!items && !error && <p className="text-sm text-muted-foreground">{t("nichePulse.loading")}</p>}
        {items && items.length === 0 && <p className="text-sm text-muted-foreground">{t("nichePulse.empty")}</p>}
        <ul className="grid gap-3 md:grid-cols-2" data-testid="trends">
          {items?.map((it, i) => (
            <li key={i} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-start gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {it.picture && <img src={it.picture} alt="" className="size-12 shrink-0 rounded object-cover" loading="lazy" />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{it.title}</p>
                  {it.traffic && <Badge variant="secondary">{t("nichePulse.trends.traffic", { n: it.traffic })}</Badge>}
                </div>
              </div>
              <NewsList items={it.news} />
              <div className="flex flex-wrap gap-2">
                <Button size="xs" variant="outline" onClick={() => onSearch(it.title)}>
                  <Search /> {t("nichePulse.searchEtsy")}
                </Button>
                <Button size="xs" variant="ghost" onClick={() => onAnalyze(it.title)}>
                  <TextSearch /> {t("nichePulse.analyze")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

const NEWS_TOPICS = ["etsy", "viral t-shirt", "pop culture", "holiday gifts", "teacher", "nurse", "sports", "political", "trending meme"];

/** Haberler: konu secilir ya da yazilir (Google News, ABD). */
export function NewsPanel({ onSearch }: { onSearch: (kw: string) => void }) {
  const t = useT();
  const [q, setQ] = useState(NEWS_TOPICS[0]);
  const [items, setItems] = useState<NewsItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (query: string) => {
    setBusy(true);
    setError(null);
    const r = await getNewsAction(query);
    setBusy(false);
    if (r.ok) setItems(r.data);
    else setError(r.error);
  }, []);
  useEffect(() => {
    const h = setTimeout(() => void load(NEWS_TOPICS[0]), 0);
    return () => clearTimeout(h);
  }, [load]);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Newspaper className="size-4" /> {t("nichePulse.news.title")}
        </CardTitle>
        <CardDescription>{t("nichePulse.news.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(q);
          }}
        >
          <Input className="h-8 w-72" value={q} maxLength={120} onChange={(e) => setQ(e.target.value)} />
          <Button size="sm" type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Search />} {t("nichePulse.news.go")}
          </Button>
          <Button size="sm" type="button" variant="outline" onClick={() => onSearch(q)}>
            {t("nichePulse.searchEtsy")}
          </Button>
        </form>
        <div className="flex flex-wrap gap-1">
          {NEWS_TOPICS.map((x) => (
            <button key={x} type="button" className="rounded-full border px-2 py-0.5 text-xs hover:bg-muted" onClick={() => (setQ(x), void load(x))}>
              {x}
            </button>
          ))}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {items && (items.length === 0 ? <p className="text-sm text-muted-foreground">{t("nichePulse.empty")}</p> : <NewsList items={items} />)}
      </CardContent>
    </Card>
  );
}

/** Arama cubugu analizi: alicilarin "etsy <kelime>" ile neler yazdigi; kim ariyor, hangi urun, hangi ek sozcukler. */
export function SearchBarPanel({ initial, onSearch }: { initial: string; onSearch: (kw: string) => void }) {
  const t = useT();
  const [q, setQ] = useState(initial);
  const [data, setData] = useState<SearchAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (kw: string) => {
    if (!kw.trim()) return;
    setBusy(true);
    setError(null);
    const r = await analyzeSearchBarAction(kw);
    setBusy(false);
    if (r.ok) setData(r.data);
    else setError(r.error);
  }, []);
  useEffect(() => {
    if (!initial) return;
    const h = setTimeout(() => (setQ(initial), void load(initial)), 0);
    return () => clearTimeout(h);
  }, [initial, load]);
  const chips = (list: { word: string; count: number }[], base: string) => (
    <div className="flex flex-wrap gap-1">
      {list.map((x) => (
        <button key={x.word} type="button" className="rounded-full border px-2 py-0.5 text-xs hover:bg-muted" title={t("nichePulse.searchEtsy")} onClick={() => onSearch(`${base} ${x.word}`)}>
          {x.word} <span className="text-muted-foreground">×{x.count}</span>
        </button>
      ))}
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <TextSearch className="size-4" /> {t("nichePulse.bar.title")}
        </CardTitle>
        <CardDescription>{t("nichePulse.bar.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(q);
          }}
        >
          <Input className="h-8 w-72" value={q} maxLength={60} placeholder="teacher shirt" onChange={(e) => setQ(e.target.value)} data-testid="searchbar-input" />
          <Button size="sm" type="submit" disabled={busy || !q.trim()}>
            {busy ? <Loader2 className="animate-spin" /> : <TextSearch />} {t("nichePulse.analyze")}
          </Button>
        </form>
        {busy && <p className="text-sm text-muted-foreground">{t("nichePulse.bar.busy")}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {data && !busy && (
          <div className="grid gap-4 lg:grid-cols-[1fr_20rem]" data-testid="searchbar-result">
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("nichePulse.bar.phrases", { count: data.phrases.length })}</p>
              {data.phrases.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("nichePulse.empty")}</p>
              ) : (
                <ol className="grid gap-1 sm:grid-cols-2">
                  {data.phrases.map((p, i) => (
                    <li key={p.phrase} className="flex items-center gap-2 rounded border px-2 py-1 text-sm">
                      <span className="w-6 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate" title={p.phrase}>
                        {p.phrase}
                      </span>
                      <span className="text-xs tabular-nums text-muted-foreground" title={t("nichePulse.bar.hitsTitle")}>
                        ×{p.hits}
                      </span>
                      <Button size="icon-xs" variant="ghost" aria-label={t("nichePulse.searchEtsy")} onClick={() => onSearch(p.phrase)}>
                        <Search />
                      </Button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("nichePulse.bar.audiences")}</p>
                {data.audiences.length ? chips(data.audiences, data.keyword) : <p className="text-xs text-muted-foreground">—</p>}
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("nichePulse.bar.products")}</p>
                {data.products.length ? chips(data.products, data.keyword) : <p className="text-xs text-muted-foreground">—</p>}
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("nichePulse.bar.modifiers")}</p>
                {data.modifiers.length ? chips(data.modifiers, data.keyword) : <p className="text-xs text-muted-foreground">—</p>}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
