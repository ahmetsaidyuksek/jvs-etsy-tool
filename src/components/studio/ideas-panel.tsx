"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Lightbulb, Loader2, Plus, Search, Sparkles } from "lucide-react";
import { addIdeaAction } from "@/app/(dashboard)/nisler/actions";
import { generatePromptsForIdeasAction } from "@/app/(dashboard)/studyo/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { IDEA_STATUSES, IDEA_STATUS_DOT, MAX_IDEAS_PER_RUN, type IdeaStatus } from "@/lib/niche/ideas";
import type { IdeaLite } from "@/lib/niche/service";
import { SEASON_KEYS } from "@/lib/seasons/calendar";
import { cn } from "@/lib/utils";

/** Formdaki ortak ayarlar (stil, kitle, yazi, notlar, set): secilen fikirlerin hepsine uygulanir. */
export type IdeaBase = { styles: string[]; audience: string; includeText: boolean; textHint: string; notes: string; specId: string | null };

const ANY = "__any__";
const NONE = "__none__";

/**
 * Prompt uretici -> Fikirler paneli: Nis takvimi ve Nis bulucudan eklenen fikirler (tek liste).
 * Sec, fikir basina adet ver, "Secilenlerden prompt uret". Buradan yeni fikir de eklenir. Bir fikre tiklamak onu formdaki nis kutusuna yazar.
 */
export function IdeasPanel({ ideas, base, configured, onPick }: { ideas: IdeaLite[]; base: () => IdeaBase; configured: boolean; onPick: (keyword: string) => void }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("open");
  const [season, setSeason] = useState<string>(ANY);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [perIdea, setPerIdea] = useState(3);
  const [newKw, setNewKw] = useState("");
  const [newSeason, setNewSeason] = useState<string>(NONE);
  const seasonName = (k: string) => t(`seasons.names.${k}` as TranslationKey);

  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    return ideas.filter(
      (i) =>
        (status === "all" || (status === "open" ? i.status === "idea" || i.status === "designing" : i.status === status)) &&
        (season === ANY || (season === NONE ? !i.seasonKey : i.seasonKey === season)) &&
        (!query || i.keyword.includes(query)),
    );
  }, [ideas, q, status, season]);
  const usedSeasons = useMemo(() => SEASON_KEYS.filter((k) => ideas.some((i) => i.seasonKey === k)), [ideas]);
  const pickedList = ideas.filter((i) => picked.has(i.id));
  const over = pickedList.length > MAX_IDEAS_PER_RUN;

  const toggle = (id: string, on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const allShownPicked = shown.length > 0 && shown.every((i) => picked.has(i.id));

  function add() {
    if (newKw.trim().length < 2) return;
    start(async () => {
      const r = await addIdeaAction(newKw, newSeason === NONE ? null : newSeason);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.data.created ? t("niche.ideas.added", { keyword: r.data.idea.keyword }) : t("niche.ideas.already", { keyword: r.data.idea.keyword }));
      setNewKw("");
      setPicked((p) => new Set(p).add(r.data.idea.id));
      router.refresh();
    });
  }

  function run() {
    if (pickedList.length === 0 || over) return;
    start(async () => {
      const r = await generatePromptsForIdeasAction({ ideaIds: pickedList.map((i) => i.id), perIdea, base: base() });
      if (!r.ok) return void toast.error(r.error);
      for (const x of r.data) if (x.error) toast.error(`${x.keyword}: ${x.error}`);
      const created = r.data.reduce((a, x) => a + x.created, 0);
      if (created > 0) toast.success(t("studio.bulk.done", { count: created, ideas: r.data.filter((x) => x.created > 0).length }));
      setPicked(new Set());
      router.refresh();
    });
  }

  return (
    <Card data-testid="ideas-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lightbulb className="size-4 text-primary" /> {t("niche.ideas.title")} <span className="text-sm font-normal text-muted-foreground">({ideas.length})</span>
          <Link href="/nisler?tab=ideas" className="ml-auto text-xs font-normal text-primary hover:underline">
            {t("nav.items.niche")} →
          </Link>
        </CardTitle>
        <CardDescription>{t("studio.ideas.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-2" data-testid="ideas-add">
          <Input className="h-8 w-64" value={newKw} maxLength={120} placeholder={t("studio.ideas.newPh")} onChange={(e) => setNewKw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} aria-label={t("studio.ideas.newPh")} />
          <SingleSelect className="w-52" value={newSeason} onChange={setNewSeason} options={[{ value: NONE, label: t("niche.ideas.noSeason") }, ...SEASON_KEYS.map((k) => ({ value: k, label: seasonName(k) }))]} />
          <Button size="sm" variant="outline" disabled={pending || newKw.trim().length < 2} onClick={add} data-testid="ideas-add-run">
            <Plus /> {t("studio.ideas.add")}
          </Button>
        </div>

        {ideas.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t("niche.ideas.empty")}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="h-8 w-52 pl-8" value={q} placeholder={t("niche.ideas.search")} aria-label={t("niche.ideas.search")} onChange={(e) => setQ(e.target.value)} />
              </div>
              <SingleSelect
                className="w-44"
                value={status}
                onChange={setStatus}
                options={[
                  { value: "open", label: t("studio.ideas.open") },
                  { value: "all", label: t("niche.ideas.filterAll") },
                  ...IDEA_STATUSES.map((s) => ({ value: s, label: t(`niche.ideaStatus.${s}` as TranslationKey) })),
                ]}
              />
              <SingleSelect
                className="w-48"
                value={season}
                onChange={setSeason}
                options={[{ value: ANY, label: t("studio.ideas.anySeason") }, { value: NONE, label: t("niche.ideas.noSeason") }, ...usedSeasons.map((k) => ({ value: k, label: seasonName(k) }))]}
              />
              <Button size="sm" variant="ghost" disabled={shown.length === 0} onClick={() => setPicked((p) => { const n = new Set(p); for (const i of shown) { if (allShownPicked) n.delete(i.id); else n.add(i.id); } return n; })}>
                {allShownPicked ? t("brand.colors.selectNone") : t("brand.colors.selectAll")}
              </Button>
            </div>

            {shown.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("brand.colors.none")}</p>
            ) : (
              <ul className="grid max-h-80 gap-1 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3" data-testid="ideas-list">
                {shown.map((i) => {
                  const on = picked.has(i.id);
                  return (
                    <li key={i.id} className={cn("flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm", on && "border-primary/60 bg-primary/5")}>
                      <Checkbox checked={on} onCheckedChange={(v) => toggle(i.id, v === true)} aria-label={i.keyword} />
                      <span className={cn("inline-block size-2 shrink-0 rounded-full", IDEA_STATUS_DOT[i.status as IdeaStatus])} title={t(`niche.ideaStatus.${i.status}` as TranslationKey)} aria-hidden />
                      <button type="button" className="min-w-0 flex-1 truncate text-left hover:underline" title={t("studio.ideas.toForm")} onClick={() => onPick(i.keyword)}>
                        {i.keyword}
                      </button>
                      {i.seasonKey && <span className="hidden truncate text-[11px] text-muted-foreground sm:inline">{seasonName(i.seasonKey)}</span>}
                      {i.promptCount > 0 && (
                        <Badge variant="secondary" className="shrink-0 text-[10px]" title={t("studio.ideas.promptCount", { count: i.promptCount })}>
                          {i.promptCount}
                        </Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
              <span className="text-sm text-muted-foreground">{t("studio.prompt.selected", { count: pickedList.length })}</span>
              <label className="flex items-center gap-1 text-sm">
                {t("studio.bulk.perIdea")}
                <Input type="number" className="h-8 w-16" min={1} max={10} value={perIdea} onChange={(e) => setPerIdea(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} />
              </label>
              <Button size="sm" disabled={pending || !configured || pickedList.length === 0 || over} onClick={run} data-testid="ideas-generate">
                {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("studio.ideas.run", { count: pickedList.length * perIdea, ideas: pickedList.length })}
              </Button>
              {over && <span className="text-xs text-destructive">{t("studio.ideas.capped", { max: MAX_IDEAS_PER_RUN })}</span>}
              <span className="w-full text-xs text-muted-foreground">{t("studio.ideas.runHint")}</span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
