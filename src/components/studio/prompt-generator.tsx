"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Archive, Check, Lightbulb, Loader2, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { addManualPromptAction, deletePromptsAction, generatePromptsAction, updatePromptAction } from "@/app/(dashboard)/studyo/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import { AUDIENCE_OPTIONS, STYLE_OPTIONS } from "@/lib/studio/prompt-core";
import type { PromptDTO, SpecDTO } from "@/lib/studio/service";
import type { IdeaLite } from "@/lib/niche/service";
import { IdeasPanel } from "./ideas-panel";
import { cn } from "@/lib/utils";

const NONE = "__none__";

function PromptRow({ p, checked, onCheck }: { p: PromptDTO; checked: boolean; onCheck: (v: boolean) => void }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(p.title);
  const [prompt, setPrompt] = useState(p.prompt);
  const [text, setText] = useState(p.text);
  const save = () =>
    start(async () => {
      const r = await updatePromptAction(p.id, { title, prompt, text });
      if (!r.ok) return void toast.error(r.error);
      setEdit(false);
      router.refresh();
    });
  return (
    <li className={cn("rounded-xl border bg-card p-3", checked && "border-primary/60 bg-primary/5")} data-testid="prompt-row">
      <div className="flex items-start gap-3">
        <Checkbox checked={checked} onCheckedChange={(v) => onCheck(v === true)} aria-label={p.title} className="mt-1" />
        <div className="min-w-0 flex-1 space-y-1.5">
          {edit ? (
            <>
              <Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
              <Textarea rows={4} value={prompt} maxLength={2000} onChange={(e) => setPrompt(e.target.value)} />
              <Input value={text} maxLength={200} placeholder={t("studio.prompt.textPh")} onChange={(e) => setText(e.target.value)} />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium">{p.title || p.keyword}</span>
                {p.style && <Badge variant="outline">{p.style}</Badge>}
                <Badge variant="outline">{t(`studio.placement.${p.placement}` as never) || p.placement}</Badge>
                {p.specName && <Badge variant="secondary">{p.specName}</Badge>}
                {p.status === "generated" && <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">{t("studio.prompt.generated", { count: p.imageCount })}</Badge>}
                <span className="text-xs text-muted-foreground">{p.keyword}</span>
              </div>
              <p className="text-sm text-muted-foreground">{p.prompt}</p>
              {p.text && (
                <p className="text-xs">
                  <span className="text-muted-foreground">{t("studio.prompt.text")}:</span> “{p.text}”
                </p>
              )}
            </>
          )}
        </div>
        <div className="flex shrink-0 gap-1">
          {edit ? (
            <>
              <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.save")} disabled={pending} onClick={save}>
                <Check />
              </Button>
              <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.cancel")} onClick={() => setEdit(false)}>
                <X />
              </Button>
            </>
          ) : (
            <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.rename")} onClick={() => setEdit(true)}>
              <Pencil />
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

/** Prompt uretici: nis/ifade + stil + kitle + yazi + set -> Gemini metin modeli prompt yazar; liste, duzenleme, secip tasarim uretme. */
export function PromptGenerator({
  prompts,
  ideas,
  specs,
  configured,
  initialKeyword,
  initialSpecId,
  textModel,
}: {
  prompts: PromptDTO[];
  ideas: IdeaLite[];
  specs: SpecDTO[];
  configured: boolean;
  initialKeyword: string;
  initialSpecId: string | null;
  textModel: string;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [keyword, setKeyword] = useState(initialKeyword);
  const [count, setCount] = useState(6);
  const [styles, setStyles] = useState<string[]>([]);
  const [audience, setAudience] = useState("");
  const [includeText, setIncludeText] = useState(true);
  const [textHint, setTextHint] = useState("");
  const [notes, setNotes] = useState("");
  const [specId, setSpecId] = useState<string>(initialSpecId ?? NONE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<"all" | "new" | "generated">("all");
  const [manual, setManual] = useState(false);
  const [mPrompt, setMPrompt] = useState("");
  const [mTitle, setMTitle] = useState("");

  const shown = useMemo(() => prompts.filter((p) => filter === "all" || p.status === filter), [prompts, filter]);
  const toggleStyle = (s: string) => setStyles((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  function generate() {
    if (keyword.trim().length < 2) return void toast.error(t("studio.prompt.keywordRequired"));
    start(async () => {
      const r = await generatePromptsAction({ keyword, count, styles, audience, includeText, textHint, notes, specId: specId === NONE ? null : specId });
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("studio.prompt.created", { count: r.data }));
      router.refresh();
    });
  }
  function addManual() {
    start(async () => {
      const r = await addManualPromptAction({ keyword, title: mTitle, prompt: mPrompt, text: "", placement: "front", specId: specId === NONE ? null : specId });
      if (!r.ok) return void toast.error(r.error);
      setMPrompt("");
      setMTitle("");
      setManual(false);
      router.refresh();
    });
  }
  function removeSelected() {
    if (!window.confirm(t("studio.prompt.confirmDelete", { count: selected.size }))) return;
    start(async () => {
      const r = await deletePromptsAction([...selected]);
      if (!r.ok) return void toast.error(r.error);
      setSelected(new Set());
      router.refresh();
    });
  }
  function archiveSelected() {
    start(async () => {
      for (const id of selected) await updatePromptAction(id, { status: "archived" });
      setSelected(new Set());
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {!configured && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("studio.noKey")}</p>}
      <IdeasPanel
        ideas={ideas}
        configured={configured}
        base={() => ({ styles, audience, includeText, textHint, notes, specId: specId === NONE ? null : specId })}
        onPick={(kw) => {
          setKeyword(kw);
          document.getElementById("sp-kw")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
      />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="size-4 text-primary" /> {t("studio.prompt.formTitle")}
          </CardTitle>
          <CardDescription>{t("studio.prompt.formHint", { model: textModel })}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[1fr_8rem_14rem]">
            <div className="space-y-1.5">
              <Label htmlFor="sp-kw">{t("studio.prompt.keyword")}</Label>
              <Input id="sp-kw" value={keyword} maxLength={120} placeholder={t("studio.prompt.keywordPh")} onChange={(e) => setKeyword(e.target.value)} data-testid="prompt-keyword" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-count">{t("studio.prompt.count")}</Label>
              <Input id="sp-count" type="number" min={1} max={20} value={count} onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sp-spec">{t("studio.prompt.spec")}</Label>
              <SingleSelect id="sp-spec" value={specId} onChange={setSpecId} options={[{ value: NONE, label: t("studio.prompt.noSpec") }, ...specs.map((s) => ({ value: s.id, label: `${s.name} (${t(`studio.spec.kind.${s.kind}`)})` }))]} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>{t("studio.prompt.styles")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {STYLE_OPTIONS.map((s) => (
                <button key={s} type="button" aria-pressed={styles.includes(s)} onClick={() => toggleStyle(s)} className={cn("rounded-full border px-2.5 py-0.5 text-xs", styles.includes(s) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sp-aud">{t("studio.prompt.audience")}</Label>
              <Input id="sp-aud" list="sp-aud-list" value={audience} maxLength={60} placeholder="women, teachers…" onChange={(e) => setAudience(e.target.value)} />
              <datalist id="sp-aud-list">
                {AUDIENCE_OPTIONS.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox checked={includeText} onCheckedChange={(v) => setIncludeText(v === true)} /> {t("studio.prompt.includeText")}
              </label>
              <Input value={textHint} disabled={!includeText} maxLength={300} placeholder={t("studio.prompt.textHintPh")} onChange={(e) => setTextHint(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sp-notes">{t("studio.prompt.notes")}</Label>
            <Textarea id="sp-notes" rows={2} value={notes} maxLength={600} placeholder={t("studio.prompt.notesPh")} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={generate} disabled={pending || !configured} data-testid="prompt-generate">
              {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("studio.prompt.generate", { count })}
            </Button>
            <Button variant="outline" onClick={() => setManual((v) => !v)}>
              <Plus /> {t("studio.prompt.addManual")}
            </Button>
          </div>
          {manual && (
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <Input value={mTitle} maxLength={80} placeholder={t("studio.prompt.titlePh")} onChange={(e) => setMTitle(e.target.value)} />
              <Textarea rows={3} value={mPrompt} maxLength={2000} placeholder={t("studio.prompt.manualPh")} onChange={(e) => setMPrompt(e.target.value)} />
              <Button size="sm" onClick={addManual} disabled={pending || mPrompt.trim().length < 10}>
                {t("studio.prompt.saveManual")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        {(["all", "new", "generated"] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", filter === f ? "bg-muted" : "text-muted-foreground hover:bg-muted/60")}>
            {t(`studio.prompt.filter.${f}`)} <span className="text-xs tabular-nums text-muted-foreground">{f === "all" ? prompts.length : prompts.filter((p) => p.status === f).length}</span>
          </button>
        ))}
        <span className="ml-auto text-sm text-muted-foreground">{t("studio.prompt.selected", { count: selected.size })}</span>
        <Button size="sm" variant="ghost" onClick={() => setSelected(selected.size === shown.length ? new Set() : new Set(shown.map((p) => p.id)))}>
          {selected.size === shown.length && shown.length > 0 ? t("brand.colors.selectNone") : t("brand.colors.selectAll")}
        </Button>
        <Button size="sm" variant="ghost" disabled={selected.size === 0 || pending} onClick={archiveSelected}>
          <Archive /> {t("studio.prompt.archive")}
        </Button>
        <Button size="sm" variant="ghost" className="text-destructive" disabled={selected.size === 0 || pending} onClick={removeSelected}>
          <Trash2 /> {t("ctlg.delete")}
        </Button>
        <Link
          href={`/studyo/uret?prompts=${[...selected].slice(0, 100).join(",")}`}
          aria-disabled={selected.size === 0}
          className={cn(buttonVariants({ size: "sm" }), selected.size === 0 && "pointer-events-none opacity-50")}
          data-testid="prompt-to-generate"
        >
          <Sparkles /> {t("studio.prompt.toGenerate", { count: selected.size })}
        </Link>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("studio.prompt.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((p) => (
            <PromptRow key={p.id} p={p} checked={selected.has(p.id)} onCheck={(v) => setSelected((prev) => { const n = new Set(prev); if (v) n.add(p.id); else n.delete(p.id); return n; })} />
          ))}
        </ul>
      )}
    </div>
  );
}
