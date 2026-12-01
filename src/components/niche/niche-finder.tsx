"use client";

import Link from "next/link";
import { Loader2, Search, Sparkles, Trash2 } from "lucide-react";
import { generatePromptsForIdeasAction } from "@/app/(dashboard)/studyo/actions";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteNicheIdeaAction, getNicheSearchAction, searchNicheAction, updateNicheIdeaAction } from "@/app/(dashboard)/nisler/actions";
import { NicheResultView } from "@/components/niche/niche-result";
import { NewsPanel, SearchBarPanel, TrendsPanel } from "@/components/niche/niche-pulse";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLocale, useT } from "@/lib/i18n/client";
import { INTL_TAGS } from "@/lib/i18n/config";
import type { TranslationKey } from "@/lib/i18n/types";
import { IDEA_STATUSES, IDEA_STATUS_DOT, MAX_IDEAS_PER_RUN, type IdeaStatus } from "@/lib/niche/ideas";
import type { IdeaRow, NicheResult, RecentSearch } from "@/lib/niche/service";
import { SEASON_KEYS, type SeasonKey } from "@/lib/seasons/calendar";
import { cn } from "@/lib/utils";

type Tab = "search" | "trends" | "bar" | "news" | "ideas" | "recent";
const selectCls = "h-8 rounded-lg border border-input bg-background px-2 text-sm";
const EXAMPLES = ["teacher valentine", "boy mom", "retro halloween sweatshirt", "nurse christmas sweatshirt", "custom family cruise shirts", "fishing dad"];

export function NicheFinder({ ideas, recent, initial }: { ideas: IdeaRow[]; recent: RecentSearch[]; initial: { q: string | null; tab: Tab; id: string | null } }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const nf = new Intl.NumberFormat(INTL_TAGS[locale]);
  const dtf = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: "medium" });
  const [tab, setTab] = useState<Tab>(initial.tab);
  // Arama cubugu analizine gonderilen kelime (trendlerden ya da aramadan)
  const [barKw, setBarKw] = useState("");
  const [keyword, setKeyword] = useState(initial.q ?? "");
  const [appendShirt, setAppendShirt] = useState(true);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [result, setResult] = useState<NicheResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [, start] = useTransition();
  const ran = useRef(false);

  const run = useCallback(
    async (kw: string, opts: { refresh?: boolean; append?: boolean } = {}) => {
      const k = kw.trim();
      if (!k) return;
      setKeyword(k);
      setTab("search");
      setError(null);
      if (opts.refresh) setRefreshing(true);
      else setBusy(true);
      const r = await searchNicheAction({
        keyword: k,
        appendShirt: opts.append ?? appendShirt,
        minPrice: minPrice ? Number(minPrice) : null,
        maxPrice: maxPrice ? Number(maxPrice) : null,
        refresh: opts.refresh,
      });
      setBusy(false);
      setRefreshing(false);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setResult(r.data);
      const url = new URL(window.location.href);
      url.searchParams.set("q", r.data.keyword);
      url.searchParams.delete("id");
      url.searchParams.delete("tab");
      window.history.replaceState(null, "", url.toString());
    },
    [appendShirt, minPrice, maxPrice],
  );

  const openSaved = useCallback(
    async (id: string) => {
      setTab("search");
      setBusy(true);
      setError(null);
      const r = await getNicheSearchAction(id);
      setBusy(false);
      if (!r.ok) return setError(r.error);
      if (r.data) {
        setResult(r.data);
        setKeyword(r.data.keyword);
      }
    },
    [],
  );

  // ?q= ile gelindiyse bir kez calistir (onbellek varsa Etsy'ye gidilmez); ?id= kayitli aramayi acar
  useEffect(() => {
    if (ran.current || (!initial.id && !initial.q)) return;
    // Zamanlayici: StrictMode'daki cift calistirmada ilki temizlenir; durum guncellemesi geri cagrida olur
    const h = setTimeout(() => {
      ran.current = true;
      if (initial.id) void openSaved(initial.id);
      // ?tab=bar&q=: arama cubugu analizi o kelimeyle acilir (Etsy aramasi yapilmaz)
      else if (initial.q && initial.tab === "bar") setBarKw(initial.q);
      else if (initial.q) void run(initial.q, { append: true });
    }, 0);
    return () => clearTimeout(h);
  }, [initial.id, initial.q, initial.tab, openSaved, run]);

  const refreshList = () => start(() => router.refresh());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 border-b" role="tablist">
        {(["search", "trends", "bar", "news", "ideas", "recent"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === k ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {k === "search" ? t("niche.tabs.search") : k === "ideas" ? t("niche.tabs.ideas", { count: ideas.length }) : k === "recent" ? t("niche.tabs.recent") : t(`nichePulse.tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab === "search" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 pt-4">
              <form
                className="grid gap-3 md:grid-cols-[1fr_7rem_7rem_auto] md:items-end"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(keyword);
                }}
              >
                <label className="space-y-1">
                  <span className="text-xs font-medium">{t("niche.form.keyword")}</span>
                  <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={t("niche.form.placeholder")} maxLength={120} data-testid="niche-keyword" />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium">{t("niche.form.minPrice")}</span>
                  <Input type="number" min={0} step="1" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium">{t("niche.form.maxPrice")}</span>
                  <Input type="number" min={0} step="1" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
                </label>
                <Button type="submit" disabled={busy || keyword.trim().length < 2} data-testid="niche-submit">
                  {busy ? <Loader2 className="animate-spin" /> : <Search />}
                  {busy ? t("niche.form.running") : t("niche.form.submit")}
                </Button>
              </form>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={appendShirt} onChange={(e) => setAppendShirt(e.target.checked)} />
                {t("niche.form.appendShirt")}
              </label>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">{t("niche.form.examples")}:</span>
                {EXAMPLES.map((ex) => (
                  <button key={ex} type="button" className="rounded-full border px-2 py-0.5 hover:bg-muted" onClick={() => void run(ex)}>
                    {ex}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">{t("niche.form.hint")}</p>
              {error && <p className="text-sm text-destructive">{error}</p>}
            </CardContent>
          </Card>
          {busy && !result && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t("niche.form.running")}
            </p>
          )}
          {result && (
            <div className={cn(busy && "opacity-60")}>
              <NicheResultView
                key={`${result.id}:${result.idea?.updatedAt ?? ""}`}
                result={result}
                onSearch={(kw) => void run(kw, { append: false })}
                onRefresh={() => void run(result.keyword, { refresh: true, append: false })}
                refreshing={refreshing}
                onIdeaSaved={() => {
                  void run(result.keyword, { append: false });
                  refreshList();
                }}
              />
            </div>
          )}
        </div>
      )}

      {tab === "trends" && <TrendsPanel onSearch={(kw) => void run(kw, { append: true })} onAnalyze={(kw) => (setBarKw(kw), setTab("bar"))} />}
      {tab === "bar" && <SearchBarPanel initial={barKw} onSearch={(kw) => void run(kw, { append: false })} />}
      {tab === "news" && <NewsPanel onSearch={(kw) => void run(kw, { append: true })} />}

      {tab === "ideas" && <IdeaTable ideas={ideas} onSearch={(kw) => void run(kw, { append: false })} onOpen={(id) => void openSaved(id)} onChanged={refreshList} />}

      {tab === "recent" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("niche.recent.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("niche.recent.empty")}</p>
            ) : (
              <ul className="divide-y text-sm">
                {recent.map((r) => (
                  <li key={r.cacheKey} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <button type="button" className="font-medium hover:underline" onClick={() => void openSaved(r.id)}>
                      {r.cacheKey}
                    </button>
                    <ScorePill score={r.score} />
                    <span className="text-xs text-muted-foreground">
                      {nf.format(r.total)} · {dtf.format(new Date(r.createdAt))}
                      {r.runs > 1 && ` · ${t("niche.recent.runs", { n: r.runs })} · ${t("niche.recent.change", { from: nf.format(r.firstTotal), to: nf.format(r.total) })}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ScorePill({ score }: { score: number | null }) {
  if (score === null) return <span className="text-xs text-muted-foreground">—</span>;
  const cls = score >= 60 ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : score >= 40 ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-rose-500/15 text-rose-700 dark:text-rose-400";
  return <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", cls)}>{score}</span>;
}

function IdeaTable({ ideas, onSearch, onOpen, onChanged }: { ideas: IdeaRow[]; onSearch: (kw: string) => void; onOpen: (id: string) => void; onChanged: () => void }) {
  const t = useT();
  const locale = useLocale();
  const nf = new Intl.NumberFormat(INTL_TAGS[locale]);
  const [statusFilter, setStatusFilter] = useState<IdeaStatus | "">("");
  const [seasonFilter, setSeasonFilter] = useState<SeasonKey | "" | "none">("");
  const [pending, setPending] = useState<string | null>(null);
  const seasonName = (k: SeasonKey) => t(`seasons.names.${k}` as TranslationKey);
  // Toplu prompt uretimi (Tasarim studyosu)
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [perIdea, setPerIdea] = useState(3);
  const [bulkBusy, setBulkBusy] = useState(false);
  const bulkPrompts = async () => {
    setBulkBusy(true);
    if (picked.size > MAX_IDEAS_PER_RUN) toast.info(t("studio.ideas.capped", { max: MAX_IDEAS_PER_RUN }));
    const r = await generatePromptsForIdeasAction({ ideaIds: [...picked].slice(0, MAX_IDEAS_PER_RUN), perIdea, base: { styles: [], audience: "", includeText: true, textHint: "", notes: "" } });
    setBulkBusy(false);
    if (!r.ok) return void toast.error(r.error);
    const created = r.data.reduce((a, x) => a + x.created, 0);
    for (const x of r.data) if (x.error) toast.error(`${x.keyword}: ${x.error}`);
    if (created > 0) toast.success(t("studio.bulk.done", { count: created, ideas: r.data.filter((x) => x.created > 0).length }));
    setPicked(new Set());
    onChanged();
  };

  const patch = async (id: string, p: Parameters<typeof updateNicheIdeaAction>[1]) => {
    setPending(id);
    const r = await updateNicheIdeaAction(id, p);
    setPending(null);
    if (!r.ok) return void toast.error(r.error);
    toast.success(t("niche.ideas.saved"));
    onChanged();
  };
  const remove = async (id: string, keyword: string) => {
    if (!window.confirm(t("niche.ideas.removeConfirm", { keyword }))) return;
    setPending(id);
    const r = await deleteNicheIdeaAction(id);
    setPending(null);
    if (!r.ok) return void toast.error(r.error);
    toast.success(t("niche.ideas.removed"));
    onChanged();
  };

  const rows = ideas.filter((i) => (!statusFilter || i.status === statusFilter) && (!seasonFilter || (seasonFilter === "none" ? i.seasonKey === null : i.seasonKey === seasonFilter)));
  const usedSeasons = SEASON_KEYS.filter((k) => ideas.some((i) => i.seasonKey === k));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("niche.ideas.title")}</CardTitle>
        {ideas.length === 0 && <CardDescription>{t("niche.ideas.empty")}</CardDescription>}
      </CardHeader>
      {ideas.length > 0 && (
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select className={selectCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as IdeaStatus | "")} aria-label={t("niche.ideas.status")}>
              <option value="">
                {t("niche.ideas.status")}: {t("niche.ideas.filterAll")}
              </option>
              {IDEA_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`niche.ideaStatus.${s}` as TranslationKey)} ({ideas.filter((i) => i.status === s).length})
                </option>
              ))}
            </select>
            <select className={selectCls} value={seasonFilter} onChange={(e) => setSeasonFilter(e.target.value as SeasonKey | "" | "none")} aria-label={t("niche.ideas.season")}>
              <option value="">
                {t("niche.ideas.season")}: {t("niche.ideas.filterAll")}
              </option>
              <option value="none">{t("niche.ideas.noSeason")}</option>
              {usedSeasons.map((k) => (
                <option key={k} value={k}>
                  {seasonName(k)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-2" data-testid="ideas-bulk-prompts">
            <span className="text-sm font-medium">{t("studio.bulk.title")}</span>
            <span className="text-xs text-muted-foreground">{t("studio.prompt.selected", { count: picked.size })}</span>
            <label className="flex items-center gap-1 text-xs">
              {t("studio.bulk.perIdea")}
              <input type="number" min={1} max={10} value={perIdea} onChange={(e) => setPerIdea(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} className="h-7 w-14 rounded-md border bg-background px-1.5" />
            </label>
            <Button size="sm" disabled={picked.size === 0 || bulkBusy} onClick={() => void bulkPrompts()}>
              {bulkBusy ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("studio.bulk.run", { count: picked.size * perIdea })}
            </Button>
            <Link href="/studyo/prompt" className="ml-auto text-xs text-primary underline-offset-4 hover:underline">
              {t("nav.items.prompts")} →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">
                    <input type="checkbox" aria-label={t("brand.colors.selectAll")} checked={rows.length > 0 && rows.every((r) => picked.has(r.id))} onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />
                  </TableHead>
                  <TableHead>{t("niche.ideas.keyword")}</TableHead>
                  <TableHead>{t("niche.ideas.season")}</TableHead>
                  <TableHead>{t("niche.ideas.status")}</TableHead>
                  <TableHead>{t("niche.ideas.priority")}</TableHead>
                  <TableHead className="text-right">{t("niche.ideas.lastScore")}</TableHead>
                  <TableHead className="text-right">{t("niche.ideas.lastTotal")}</TableHead>
                  <TableHead className="text-right">{t("niche.ideas.coverage")}</TableHead>
                  <TableHead>{t("niche.ideas.notes")}</TableHead>
                  <TableHead>{t("niche.ideas.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((i) => (
                  <TableRow key={i.id} className={cn(pending === i.id && "opacity-60")}>
                    <TableCell>
                      <input type="checkbox" aria-label={i.keyword} checked={picked.has(i.id)} onChange={(e) => setPicked((prev) => { const n = new Set(prev); if (e.target.checked) n.add(i.id); else n.delete(i.id); return n; })} />
                    </TableCell>
                    <TableCell className="font-medium">
                      <span className={cn("mr-1.5 inline-block size-2 rounded-full", IDEA_STATUS_DOT[i.status])} aria-hidden />
                      {i.keyword}
                    </TableCell>
                    <TableCell>
                      <select className={selectCls} value={i.seasonKey ?? ""} onChange={(e) => void patch(i.id, { seasonKey: (e.target.value || null) as SeasonKey | null })} aria-label={t("niche.ideas.season")}>
                        <option value="">{t("niche.ideas.noSeason")}</option>
                        {SEASON_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {seasonName(k)}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell>
                      <select className={selectCls} value={i.status} onChange={(e) => void patch(i.id, { status: e.target.value as IdeaStatus })} aria-label={t("niche.ideas.status")}>
                        {IDEA_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {t(`niche.ideaStatus.${s}` as TranslationKey)}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell>
                      <select className={selectCls} value={i.priority} onChange={(e) => void patch(i.id, { priority: Number(e.target.value) })} aria-label={t("niche.ideas.priority")}>
                        {[1, 2, 3].map((p) => (
                          <option key={p} value={p}>
                            {t(`niche.priority.${p}` as TranslationKey)}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell className="text-right">
                      {i.lastSearchId ? (
                        <button type="button" onClick={() => onOpen(i.lastSearchId as string)}>
                          <ScorePill score={i.lastScore} />
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">{t("niche.ideas.never")}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{i.lastTotal !== null ? nf.format(i.lastTotal) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{i.coverage}</TableCell>
                    <TableCell className="min-w-48">
                      <textarea
                        className="min-h-8 w-full rounded-lg border border-input bg-background px-2 py-1 text-xs"
                        defaultValue={i.notes}
                        maxLength={2000}
                        placeholder={t("niche.ideas.notesPlaceholder")}
                        aria-label={t("niche.ideas.notes")}
                        onBlur={(e) => {
                          if (e.target.value !== i.notes) void patch(i.id, { notes: e.target.value });
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button type="button" size="sm" variant="outline" onClick={() => onSearch(i.keyword)}>
                          <Search />
                          {t("niche.ideas.search")}
                        </Button>
                        <Button type="button" size="icon-sm" variant="ghost" aria-label={t("niche.ideas.remove")} onClick={() => void remove(i.id, i.keyword)}>
                          <Trash2 />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
