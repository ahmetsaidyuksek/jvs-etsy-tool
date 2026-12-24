"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Library, Loader2, Save, Send, Sparkles, Wand2 } from "lucide-react";
import { getBulkLibraryTagsAction } from "@/app/(dashboard)/bulk/actions";
import { autoTitleTagsAction, saveWizardTextAction, type WizardTextItem } from "@/app/(dashboard)/new-product/actions";
import { isPlaceholderTitle } from "@/lib/seo/score";
import { TagInput } from "@/components/listings/tag-input";
import { TemplateCodeChips } from "@/components/templates/template-help";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TAGS_MAX, validateTag, validateTitle } from "@/lib/etsy/limits";
import { useT } from "@/lib/i18n/client";
import { resolveTemplate } from "@/lib/templates/listing-template";
import { appendLibraryTags } from "@/lib/tags/library";
import type { WizardListingRow } from "@/lib/wizard/listings";
import { applyTitlePattern } from "@/lib/wizard/title-pattern";
import { buildWizardHref, stepHref, type WizardState } from "@/lib/wizard/state";

type Draft = { title: string; tags: string[] };
const SAVE_CHUNK = 50;
const PATTERN_ID = "wizard-title-pattern";

const sameDraft = (a: Draft, b: Draft) => a.title === b.title && a.tags.length === b.tags.length && a.tags.every((x, i) => x === b.tags[i]);

/** 3. adim: yeni taslak ilanlarin basligi ve etiketleri (sablon sistemi + etiket kutuphanesi + elle duzenleme). */
export function WizardText({ rows, state }: { rows: WizardListingRow[]; state: WizardState }) {
  const t = useT();
  const router = useRouter();
  const base = useMemo<WizardState>(() => ({ ...state, listings: rows.map((r) => r.id) }), [state, rows]);
  // Sunucudan gelen degerler (kayitli hal) ve duzenlenen taslaklar
  const [saved, setSaved] = useState<Record<string, Draft>>(() => Object.fromEntries(rows.map((r) => [r.id, { title: r.title, tags: r.tags }])));
  const [drafts, setDrafts] = useState<Record<string, Draft>>(saved);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pattern, setPattern] = useState("");
  const [resolveNow, setResolveNow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [errorsById, setErrorsById] = useState<Record<string, string>>({});
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoNote, setAutoNote] = useState<string | null>(null);
  const autoRan = useRef(false);

  const dirtyIds = useMemo(() => rows.filter((r) => drafts[r.id] && saved[r.id] && !sameDraft(drafts[r.id], saved[r.id])).map((r) => r.id), [rows, drafts, saved]);

  // Kaydedilmemis degisiklik varken sekmeyi kapatirken uyar
  useEffect(() => {
    if (dirtyIds.length === 0) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirtyIds.length]);

  function setDraft(id: string, patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  const targets = selected.size > 0 ? rows.filter((r) => selected.has(r.id)) : rows;

  /** Otomatik baslik + etiket: bolum adi, Etsy'deki rakip etiketleri/ifadeleri ve etiket kutuphanesi (kaydetmez; taslaga uygular). */
  async function runAuto(list: WizardListingRow[], onlyPlaceholder: boolean) {
    if (list.length === 0) return;
    setAutoBusy(true);
    try {
      const res = await autoTitleTagsAction(
        list.map((r) => r.id),
        { onlyPlaceholder },
      );
      if (!res.ok) {
        toast.error(res.error === "invalid" ? t("wizard.text.saveInvalid") : res.error);
        return;
      }
      setDrafts((prev) => {
        const next = { ...prev };
        for (const it of res.items) if (next[it.id]) next[it.id] = { title: it.title, tags: it.tags };
        return next;
      });
      const fromEtsy = res.items.filter((i) => i.source === "etsy").length;
      setAutoNote(res.etsyError ? t("gen.autoLibraryOnly") : t("gen.autoDone", { count: res.items.length, etsy: fromEtsy }));
      toast.success(t("gen.autoApplied", { count: res.items.length }));
    } catch {
      toast.error(t("gen.autoFailed"));
    } finally {
      setAutoBusy(false);
    }
  }

  // Ilk acilista basliklar bossa / SKU koduysa otomatik doldur (bir kez; kayit kullanicinin onayiyla)
  useEffect(() => {
    if (autoRan.current || rows.length === 0) return;
    autoRan.current = true;
    if (!rows.some((r) => isPlaceholderTitle(r.title, r.sku))) return;
    const id = setTimeout(() => void runAuto(rows, true), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  function applyPattern() {
    if (!pattern.trim()) {
      toast.error(t("wizard.text.patternEmpty"));
      return;
    }
    let problems = 0;
    const next = { ...drafts };
    for (const r of targets) {
      const res = applyTitlePattern(pattern, r.ctx, resolveNow);
      if (res.error === "title-code") {
        toast.error(t("wizard.text.patternTitleCode"));
        return;
      }
      if (res.error) {
        problems++;
        continue;
      }
      next[r.id] = { ...next[r.id], title: res.title };
    }
    setDrafts(next);
    if (problems > 0) toast.warning(t("wizard.text.patternProblems", { count: problems }));
    else toast.success(t("wizard.text.patternApplied", { count: targets.length }));
  }

  async function addLibraryTags(list: WizardListingRow[]) {
    setLibraryBusy(true);
    try {
      const res = await getBulkLibraryTagsAction(list.map((r) => r.id));
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      let changed = 0;
      let empty = 0;
      const next = { ...drafts };
      for (const r of list) {
        const lib = res.tags[r.id] ?? [];
        if (lib.length === 0) {
          empty++;
          continue;
        }
        const out = appendLibraryTags(next[r.id].tags, lib, TAGS_MAX);
        if (out.added.length > 0) {
          next[r.id] = { ...next[r.id], tags: out.tags };
          changed++;
        }
      }
      setDrafts(next);
      if (changed > 0) toast.success(t("wizard.text.libraryAdded", { count: changed }));
      else toast.info(empty === list.length ? t("wizard.text.libraryEmpty") : t("wizard.text.libraryNothingNew"));
    } catch {
      toast.error(t("wizard.text.libraryFailed"));
    } finally {
      setLibraryBusy(false);
    }
  }

  /** Degisen satirlari kaydeder; tamamen basariliysa true. */
  async function save(): Promise<boolean> {
    if (dirtyIds.length === 0) return true;
    setSaving(true);
    const errs: Record<string, string> = {};
    let okCount = 0;
    try {
      for (let i = 0; i < dirtyIds.length; i += SAVE_CHUNK) {
        const items: WizardTextItem[] = dirtyIds.slice(i, i + SAVE_CHUNK).map((id) => ({ id, title: drafts[id].title, tags: drafts[id].tags }));
        const res = await saveWizardTextAction(items);
        if (!res.ok) {
          for (const it of items) errs[it.id] = res.error === "invalid" ? t("wizard.text.saveInvalid") : res.error;
          continue;
        }
        for (const r of res.results) {
          if (r.ok) {
            okCount++;
            const d: Draft = { title: r.title ?? drafts[r.id].title, tags: r.tags ?? drafts[r.id].tags };
            setSaved((prev) => ({ ...prev, [r.id]: d }));
            setDrafts((prev) => ({ ...prev, [r.id]: d }));
          } else {
            errs[r.id] = r.error === "imported" ? t("wizard.text.imported") : r.error === "notFound" ? t("wizard.text.notFound") : (r.error ?? t("wizard.text.saveFailed"));
          }
        }
      }
    } catch {
      toast.error(t("wizard.text.saveFailed"));
      setSaving(false);
      return false;
    }
    setErrorsById(errs);
    setSaving(false);
    const failed = Object.keys(errs).length;
    if (failed === 0) {
      toast.success(t("wizard.text.saved", { count: okCount }));
      return true;
    }
    toast.warning(t("wizard.text.savedPartial", { saved: okCount, failed }));
    return false;
  }

  async function saveAndContinue() {
    if (await save()) router.push(stepHref(base, "review"));
  }

  /** Kaydet ve inceleme adiminda taslaklari Etsy'ye otomatik gonder (yalnizca taslak; yayinlanmaz). */
  async function saveAndSend() {
    if (await save()) router.push(buildWizardHref({ ...base, step: "review", auto: true }));
  }

  if (rows.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 py-6 text-sm">
          <p className="font-medium">{t("wizard.text.empty")}</p>
          <p className="text-muted-foreground">{t("wizard.text.emptyHint")}</p>
          <Link href={stepHref(base, "mockup")} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft /> {t("wizard.back.mockup")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  const allSelected = selected.size === rows.length;

  return (
    <div className="space-y-4">
      <Card className="border-primary/40" data-testid="wizard-auto-copy">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" /> {t("gen.autoTitle")}
          </CardTitle>
          <CardDescription>{t("gen.autoHint")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={autoBusy} onClick={() => void runAuto(targets, false)} data-testid="wizard-auto-run">
            {autoBusy ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {selected.size > 0 ? t("gen.autoRunSelected", { count: selected.size }) : t("gen.autoRunAll", { count: rows.length })}
          </Button>
          <Button type="button" variant="outline" disabled={autoBusy} onClick={() => void runAuto(targets, true)}>
            {t("gen.autoTagsOnly")}
          </Button>
          {autoNote && <span className="text-xs text-muted-foreground">{autoNote}</span>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("wizard.text.patternTitle")}</CardTitle>
          <CardDescription>{t("wizard.text.patternHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1 space-y-1.5">
              <Label htmlFor={PATTERN_ID}>{t("wizard.text.pattern")}</Label>
              <Input id={PATTERN_ID} value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder={t("wizard.text.patternPlaceholder")} />
            </div>
            <Button type="button" onClick={applyPattern}>
              <Wand2 /> {selected.size > 0 ? t("wizard.text.applySelected", { count: selected.size }) : t("wizard.text.applyAll", { count: rows.length })}
            </Button>
            <Button type="button" variant="outline" disabled={libraryBusy} onClick={() => void addLibraryTags(targets)}>
              {libraryBusy ? <Loader2 className="animate-spin" /> : <Library />}
              {selected.size > 0 ? t("wizard.text.libraryTagsSelected", { count: selected.size }) : t("wizard.text.libraryTagsAll", { count: rows.length })}
            </Button>
          </div>
          <TemplateCodeChips targetId={PATTERN_ID} value={pattern} onChange={setPattern} exclude={["title", "design"]} />
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={resolveNow} onCheckedChange={(v) => setResolveNow(v === true)} aria-label={t("wizard.text.resolveNow")} />
            <span>
              {t("wizard.text.resolveNow")}
              <span className="block text-xs text-muted-foreground">{t("wizard.text.resolveNowHint")}</span>
            </span>
          </label>
        </CardContent>
      </Card>

      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(v) => setSelected(v === true ? new Set(rows.map((r) => r.id)) : new Set())}
                  aria-label={t("wizard.text.selectAll")}
                />
              </TableHead>
              <TableHead className="min-w-32">{t("wizard.text.colListing")}</TableHead>
              <TableHead className="min-w-72">{t("wizard.text.colTitle")}</TableHead>
              <TableHead className="min-w-72">{t("wizard.text.colTags")}</TableHead>
              <TableHead className="min-w-56">{t("wizard.text.colDescription")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const d = drafts[r.id];
              const dirty = dirtyIds.includes(r.id);
              const resolved = resolveTemplate(d.title, { ...r.ctx, title: "" }).text;
              const titleProblem = d.title.trim() ? validateTitle(resolved, t) : t("wizard.text.titleRequired");
              const hasCodes = resolved !== d.title;
              return (
                <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined} className="align-top">
                  <TableCell>
                    <Checkbox
                      checked={selected.has(r.id)}
                      onCheckedChange={(v) =>
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (v === true) next.add(r.id);
                          else next.delete(r.id);
                          return next;
                        })
                      }
                      aria-label={t("wizard.text.selectRow", { sku: r.sku })}
                    />
                  </TableCell>
                  <TableCell className="space-y-1 whitespace-normal">
                    <Link href={`/listings/${r.id}`} className="block font-mono text-sm font-medium underline-offset-4 hover:underline">
                      {r.sku || r.id}
                    </Link>
                    {r.profileName && <span className="block text-xs text-muted-foreground">{r.profileName}</span>}
                    <span className="block text-xs text-muted-foreground tabular-nums">{t("wizard.text.images", { count: r.imageCount })}</span>
                    {dirty && <Badge variant="outline">{t("wizard.text.unsaved")}</Badge>}
                  </TableCell>
                  <TableCell className="space-y-1 whitespace-normal">
                    <Input
                      value={d.title}
                      onChange={(e) => setDraft(r.id, { title: e.target.value })}
                      aria-label={t("wizard.text.titleAria", { sku: r.sku })}
                      aria-invalid={titleProblem ? true : undefined}
                    />
                    {hasCodes && (
                      <p className="text-xs text-muted-foreground">
                        {t("wizard.text.willSend")} <span className="text-foreground">{resolved}</span>
                      </p>
                    )}
                    <p className="text-xs tabular-nums text-muted-foreground">{t("wizard.text.titleLength", { count: [...resolved].length })}</p>
                    {titleProblem && <p className="text-xs text-destructive">{titleProblem}</p>}
                    {errorsById[r.id] && <p className="text-xs text-destructive">{errorsById[r.id]}</p>}
                  </TableCell>
                  <TableCell className="space-y-1.5 whitespace-normal">
                    <TagInput
                      id={`tags-${r.id}`}
                      value={d.tags}
                      onChange={(next) => setDraft(r.id, { tags: next })}
                      max={TAGS_MAX}
                      noun={t("lf.nouns.tag")}
                      validate={(s) => validateTag(s, t)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={d.tags.length >= TAGS_MAX ? "default" : "outline"} className="tabular-nums">
                        {t("wizard.text.tagCount", { count: d.tags.length, max: TAGS_MAX })}
                      </Badge>
                      <Button type="button" variant="outline" size="xs" disabled={libraryBusy} onClick={() => void addLibraryTags([r])}>
                        <Library /> {t("wizard.text.libraryTags")}
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-normal text-xs text-muted-foreground">
                    {r.descriptionPreview ? (
                      <>
                        {r.descriptionPreview}
                        {r.descriptionLength > r.descriptionPreview.length ? "…" : ""}
                        <span className="mt-1 block tabular-nums">{t("wizard.text.descLength", { count: r.descriptionLength })}</span>
                      </>
                    ) : (
                      <span className="text-destructive">{t("wizard.text.noDescription")}</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-xl border bg-background/95 p-3 backdrop-blur">
        <Link href={stepHref(base, "mockup")} className={buttonVariants({ variant: "ghost" })}>
          <ArrowLeft /> {t("wizard.back.mockup")}
        </Link>
        <span className="text-sm text-muted-foreground tabular-nums">{t("wizard.text.dirtyCount", { count: dirtyIds.length })}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={saving || dirtyIds.length === 0} onClick={() => void save()}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />} {t("wizard.text.save")}
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={() => void saveAndContinue()}>
            {t("wizard.text.saveContinue")} <ArrowRight />
          </Button>
          <Button type="button" disabled={saving || autoBusy} onClick={() => void saveAndSend()} data-testid="wizard-save-send">
            <Send /> {t("gen.saveSend")}
          </Button>
        </div>
      </div>
    </div>
  );
}
