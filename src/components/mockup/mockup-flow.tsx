"use client";

import { storageKeyForView } from "@/lib/browser-scope";
import { useTrackedTransition as useTransition, useBusyState } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, ImagePlus, Wand2 } from "lucide-react";
import { createDraftsAction } from "@/app/(dashboard)/mockup/actions";
import { MockupRun, type RunPair, type RunResults } from "@/components/mockup/mockup-run";
import { SkuGrid, type SkuSelection } from "@/components/skus/sku-grid";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { MAX_COMBINATIONS_PER_CALL, MAX_SKUS_PER_CALL, MAX_PROFILES_PER_CALL, type CreateDraftsOutcome } from "@/lib/mockup/types";
import { missingMockupTones, type InkTone as PlanTone } from "@/lib/mockups/plan";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { compatibleColors } from "@/lib/profiles/colors";
import { lastProfilesKey, parseRemembered, preselectProfiles, type ProfileUsage } from "@/lib/wizard/profiles";
import { buildWizardHref } from "@/lib/wizard/state";
import type { SkuCardDTO } from "@/lib/sections/types";
import type { ColorOption, InkTone } from "@/lib/profiles/types";
import { cn } from "cn";

export type MockupSection = {
  id: string;
  name: string;
  code: string;
  /** Dosyası yüklenmiş (hazır) SKU sayısı */
  readyCount: number;
};

export type MockupProfile = {
  id: string;
  name: string;
  minPriceCents: number;
  maxPriceCents: number;
  sizeCount: number;
  colors: ColorOption[];
  /** Yüklenmiş boş mockup sayısı ve tonlara göre dağılımı (rengi profilde tanımlı olanlar) */
  mockupCount: number;
  /** Yuklenmis boş mockup'ı olmayan profil renkleri */
  missingColors: string[];
  lightMockups: number;
  darkMockups: number;
  /** Yüklenmiş sabit fotoğraf sayısı ve video var mı */
  fixedCount: number;
  hasVideo: boolean;
};

type Props = {
  targetShopId: string;
  sections: MockupSection[];
  selectedSectionId: string | null;
  skus: SkuCardDTO[];
  profiles: MockupProfile[];
  /** Google Drive bağlantısı var mı (mockup üretimi için gerekli) */
  googleConnected: boolean;
  /** URL'den (?skus=) gelen, sunucuda dogrulanmis on secili SKU kimlikleri */
  preselectedSkuIds?: string[];
  /** Bolumdeki ilanlarda daha once kullanilan profiller (akilli on secim) */
  profileUsage?: ProfileUsage[];
  /** true: "Yeni urun" sihirbazinin 2. adimi (bolum baglantilari ve "Devam" sihirbaza gider) */
  wizard?: boolean;
};

/** Elle secim kipinde bir seferde en fazla bu kadar SKU x profil cifti cizilir (hepsi bellekte tutulur). */
const MAX_RUN_PAIRS = 10;
/** Otomatik kipte cift cift cizilip yuklenir ve gorseller serbest birakilir; bu yuzden sinir daha yuksek. */
const MAX_AUTO_PAIRS = 60;

type Result = CreateDraftsOutcome;

const PREVIEW_LIMIT = 50;
const EMPTY_SET: ReadonlySet<string> = new Set();

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

type PlannedItem = { skuId: string; designName: string; profileName: string; title: string; colorCount: number; sizeCount: number };

/** Ozet icin plan: istemcide hesaplanir; sunucu islemde her seyi yeniden kontrol eder. */
function buildPlan(designs: SkuCardDTO[], profiles: MockupProfile[]) {
  let existing = 0;
  const toCreate: PlannedItem[] = [];
  const noColors: { designName: string; profileName: string; inkTone: InkTone }[] = [];

  for (const d of designs) {
    for (const p of profiles) {
      if (d.listedProfileIds.includes(p.id)) {
        existing++;
        continue;
      }
      const colors = compatibleColors(p.colors, d.inkTone);
      if (p.colors.length > 0 && colors.length === 0) {
        noColors.push({ designName: d.displayName, profileName: p.name, inkTone: d.inkTone });
        continue;
      }
      toCreate.push({
        skuId: d.id,
        designName: d.displayName,
        profileName: p.name,
        title: d.code,
        colorCount: colors.length,
        sizeCount: p.sizeCount,
      });
    }
  }
  return { total: designs.length * profiles.length, existing, noColors, toCreate };
}

function Section({ step, title, children, className }: { step: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardDescription className="text-xs font-medium">{step}</CardDescription>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const subscribeNoop = () => () => undefined;

export function MockupFlow({ targetShopId, sections, selectedSectionId, skus: designs, profiles, googleConnected, preselectedSkuIds, profileUsage, wizard = false }: Props) {
  const t = useT();
  const router = useRouter();
  const [hideListed, setHideListed] = useState(false);
  const [designSel, setDesignSel] = useState<{ sectionId: string | null; ids: Set<string> }>(() => ({
    sectionId: selectedSectionId,
    ids: new Set(preselectedSkuIds ?? []),
  }));
  // Profil secimi: kullanici dokunana kadar akilli on secim (null = dokunulmadi)
  const [userProfileIds, setUserProfileIds] = useState<Set<string> | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();
  const [run, setRun] = useState<{ id: number; sectionId: string | null; pairs: RunPair[]; auto: boolean } | null>(null);
  const [runBusy, setRunBusy] = useBusyState(false);
  const [runResults, setRunResults] = useState<RunResults | null>(null);
  const [detailed, setDetailed] = useState(false);
  const [editSkus, setEditSkus] = useState(false);
  const runRef = useRef<HTMLDivElement>(null);
  const onRunBusy = useCallback((b: boolean) => setRunBusy(b), [setRunBusy]);

  const visibleDesigns = useMemo(
    () =>
      hideListed && profiles.length > 0
        ? designs.filter((d) => !profiles.every((p) => d.listedProfileIds.includes(p.id)))
        : designs,
    [designs, profiles, hideListed],
  );

  // Secim yalnizca bu bolume aittir; bolum degisince onceki secim kendiliginden gecersiz olur.
  const rawSelected = designSel.sectionId === selectedSectionId ? designSel.ids : EMPTY_SET;
  const selectedDesigns = useMemo(() => visibleDesigns.filter((d) => rawSelected.has(d.id)), [visibleDesigns, rawSelected]);
  const effectiveSelected = useMemo(() => new Set(selectedDesigns.map((d) => d.id)), [selectedDesigns]);

  // Akilli profil on secimi: bu bolumde son kullanilanlar (tarayici hafizasi) -> bolumde daha once kullanilanlar -> tek profil
  const memoryKey = lastProfilesKey(selectedSectionId);
  const rememberedRaw = useSyncExternalStore(
    subscribeNoop,
    () => {
      try {
        return window.localStorage.getItem(storageKeyForView(memoryKey)) ?? "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  const preselect = useMemo(
    () =>
      preselectProfiles({
        activeIds: profiles.map((p) => p.id),
        remembered: parseRemembered(rememberedRaw),
        usage: profileUsage,
        max: MAX_PROFILES_PER_CALL,
      }),
    [profiles, rememberedRaw, profileUsage],
  );
  const profileIds = useMemo(() => userProfileIds ?? new Set(preselect.ids), [userProfileIds, preselect]);
  const selectedProfiles = useMemo(() => profiles.filter((p) => profileIds.has(p.id)), [profiles, profileIds]);

  const plan = useMemo(() => buildPlan(selectedDesigns, selectedProfiles), [selectedDesigns, selectedProfiles]);
  const combos = selectedDesigns.length * selectedProfiles.length;
  const overLimit =
    selectedDesigns.length > MAX_SKUS_PER_CALL ||
    selectedProfiles.length > MAX_PROFILES_PER_CALL ||
    combos > MAX_COMBINATIONS_PER_CALL;

  const selection: SkuSelection = {
    selectedIds: effectiveSelected,
    onChange: (next) => setDesignSel({ sectionId: selectedSectionId, ids: next }),
  };

  function toggleProfile(id: string, on: boolean) {
    const next = new Set(profileIds);
    if (on) next.add(id);
    else next.delete(id);
    setUserProfileIds(next);
  }

  /** Sihirbazda bolum kartlari sihirbaza, aksi halde /mockup'a baglanir. */
  const sectionHref = (id: string) => (wizard ? buildWizardHref({ step: "mockup", section: id }) : `/mockup?section=${encodeURIComponent(id)}`);

  function submit() {
    const designIds = selectedDesigns.map((d) => d.id);
    const ids = selectedProfiles.map((p) => p.id);
    startTransition(async () => {
      const res = await createDraftsAction({ targetShopId, skuIds: designIds, profileIds: ids });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const { ok: _ok, ...outcome } = res;
      void _ok;
      setResult(outcome);
      setDesignSel({ sectionId: selectedSectionId, ids: new Set() });
      setUserProfileIds(new Set());
      toast.success(t("mockupFlow.draftsCreated", { count: outcome.created }));
    });
  }

  function resetResult() {
    setResult(null);
  }

  const selectedSection = sections.find((n) => n.id === selectedSectionId) ?? null;
  const selectedTones = useMemo(
    () => [...new Set(selectedDesigns.flatMap((d) => d.designs.map((x) => x.inkTone)))] as PlanTone[],
    [selectedDesigns],
  );
  const runPairsNow: RunPair[] = useMemo(
    () => selectedDesigns.flatMap((sku) => selectedProfiles.map((profile) => ({ sku, profile }))),
    [selectedDesigns, selectedProfiles],
  );
  const runPairs = run && run.sectionId === selectedSectionId ? run.pairs : [];
  const maxPairs = detailed ? MAX_RUN_PAIRS : MAX_AUTO_PAIRS;
  const runOverLimit = runPairsNow.length > maxPairs;
  const runId = run?.id ?? 0;

  function startRun() {
    // Bu bolumde kullanilan profilleri hatirla (sonraki seferde on secilir)
    try {
      window.localStorage.setItem(storageKeyForView(memoryKey), JSON.stringify(selectedProfiles.map((p) => p.id)));
    } catch {
      // hafiza kullanilamiyorsa sessizce gec
    }
    setRunResults(null);
    setRun((prev) => ({ id: (prev?.id ?? 0) + 1, sectionId: selectedSectionId, pairs: runPairsNow, auto: !detailed }));
  }

  useEffect(() => {
    if (runId > 0) runRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [runId]);
  const submitDisabled = pending || plan.toCreate.length === 0 || overLimit;

  /** Sihirbaz: olusturulan taslak ilanlarla metin adimina gec (durum URL'de). */
  function continueToText(listingIds: string[], skuIds: string[]) {
    router.push(buildWizardHref({ step: "text", section: selectedSectionId ?? undefined, skus: skuIds, listings: listingIds }));
  }

  const runSkuIds = [...new Set(runPairs.map((p) => p.sku.id))];
  const showContinue = !!runResults && runResults.listingIds.length > 0 && !runResults.busy;

  return (
    <div className="space-y-6">
      {result && (
        <ResultCard
          result={result}
          onNewSelection={resetResult}
          wizard={wizard}
          onContinue={wizard ? () => continueToText(result.ids, [...new Set(selectedDesigns.map((d) => d.id))]) : undefined}
        />
      )}

      <Section step={t("mockupFlow.sectionStep")} title={t("mockupFlow.sectionTitle")}>
        {sections.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-6 text-sm">
            <p className="font-medium">{t("mockupFlow.noSections")}</p>
            <p className="text-muted-foreground">
              {t("mockupFlow.noSectionsHintBefore")}{" "}
              <Link href="/sections" className="underline underline-offset-4">
                {t("nav.items.sections")}
              </Link>{" "}
              {t("mockupFlow.noSectionsHintAfter")}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sections.map((n) => {
              const isSelected = n.id === selectedSectionId;
              return (
                <Link
                  key={n.id}
                  href={sectionHref(n.id)}
                  scroll={false}
                  aria-current={isSelected ? "true" : undefined}
                  className={cn(
                    "flex flex-col gap-1 rounded-xl border p-4 transition-colors hover:bg-muted",
                    isSelected && "ring-2 ring-primary",
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    {n.name}
                    <span className="font-mono text-xs text-muted-foreground">{n.code}</span>
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">{t("mockupFlow.readyDesigns", { count: n.readyCount })}</span>
                </Link>
              );
            })}
          </div>
        )}
      </Section>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-6">
          {!selectedSection ? (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              {t("mockupFlow.pickSectionFirst")}
            </div>
          ) : (
            <>
              <Section step={t("mockupFlow.skusStep")} title={t("mockupFlow.skusTitle", { section: selectedSection.name })}>
                {designs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("mockupFlow.noReadyDesigns")}{" "}
                    <Link href={`/sections/${selectedSection.id}`} className="underline underline-offset-4">
                      {t("mockupFlow.goToSection")}
                    </Link>
                  </p>
                ) : !editSkus && (preselectedSkuIds?.length ?? 0) > 0 && effectiveSelected.size > 0 ? (
                  <div className="space-y-3" data-testid="skus-compact">
                    <p className="text-sm text-muted-foreground">{t("mockupFlow.preselected", { count: effectiveSelected.size })}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedDesigns.map((d) => (
                        <Badge key={d.id} variant="outline" className="font-mono font-normal">
                          {d.code}
                        </Badge>
                      ))}
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditSkus(true)}>
                      {t("mockupFlow.changeSelection")}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={hideListed}
                        onCheckedChange={(v) => setHideListed(v === true)}
                        aria-label={t("mockupFlow.hideListed")}
                      />
                      {t("mockupFlow.hideListed")}
                    </label>
                    {visibleDesigns.length === 0 ? (
                      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                        {t("mockupFlow.allListed")}
                      </p>
                    ) : (
                      <SkuGrid skus={visibleDesigns} selection={selection} />
                    )}
                  </div>
                )}
              </Section>

              <Section step={t("mockupFlow.profilesStep")} title={t("mockupFlow.profilesTitle")}>
                {profiles.length === 0 ? (
                  <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-6 text-sm">
                    <p className="text-muted-foreground">{t("mockupFlow.noProfiles")}</p>
                    <Link href="/profiles" className={buttonVariants({ variant: "outline", size: "sm" })}>
                      {t("mockupFlow.goToProfiles")}
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {userProfileIds === null && (preselect.source === "remembered" || preselect.source === "section") && (
                      <p className="text-xs text-muted-foreground" data-testid="profiles-hint">
                        {t(preselect.source === "remembered" ? "mockupFlow.profilesHintRemembered" : "mockupFlow.profilesHintSection")}
                      </p>
                    )}
                    <div className="grid gap-2 sm:grid-cols-2">
                      {profiles.map((p) => {
                        const light = p.colors.filter((c) => c.shade === "light").length;
                        const dark = p.colors.length - light;
                        const checked = profileIds.has(p.id);
                        return (
                          <label
                            key={p.id}
                            className={cn(
                              "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-muted/50",
                              checked && "border-primary ring-1 ring-primary",
                            )}
                          >
                            <Checkbox checked={checked} onCheckedChange={(v) => toggleProfile(p.id, v === true)} className="mt-0.5" />
                            <span className="min-w-0 space-y-0.5">
                              <span className="block truncate font-medium">{p.name}</span>
                              <span className="block text-xs text-muted-foreground tabular-nums">
                                {p.minPriceCents === p.maxPriceCents
                                  ? usd(p.minPriceCents)
                                  : `${usd(p.minPriceCents)}–${usd(p.maxPriceCents)}`}
                                {" · "}
                                {p.colors.length === 0 ? t("mockupFlow.noColors") : t("mockupFlow.lightDark", { light, dark })}
                                {" · "}
                                {t("mockupFlow.sizes", { count: p.sizeCount })}
                              </span>
                              <span className="block text-xs text-muted-foreground tabular-nums">
                                {t("mockupFlow.mockupCounts", { blanks: p.mockupCount, fixed: p.fixedCount })}
                                {p.hasVideo ? `, ${t("mockupFlow.video")}` : ""}
                              </span>
                              {p.mockupCount === 0 ? (
                                <span className="flex items-center gap-1 text-xs text-destructive">
                                  <AlertTriangle className="size-3" /> {t("mockupFlow.noBlankMockups")}{" "}
                                  <Link href={`/profiles/${p.id}#bos-mockup`} className="underline underline-offset-4" onClick={(e) => e.stopPropagation()}>
                                    {t("mockupFlow.goToLinking")}
                                  </Link>
                                </span>
                              ) : (
                                p.missingColors.length > 0 && (
                                  <span className="flex flex-wrap items-center gap-1 text-xs text-amber-700 dark:text-amber-400" data-testid="profile-missing-colors">
                                    <AlertTriangle className="size-3" /> {t("mockupFlow.missingColors", { colors: p.missingColors.join(", ") })}{" "}
                                    <Link href={`/profiles/${p.id}#bos-mockup`} className="underline underline-offset-4" onClick={(e) => e.stopPropagation()}>
                                      {t("mockupFlow.goToLinking")}
                                    </Link>
                                  </span>
                                )
                              )}
                              {p.mockupCount > 0 &&
                                checked &&
                                missingMockupTones(selectedTones, { light: p.lightMockups, dark: p.darkMockups }).map((tone) => (
                                  <span key={tone} className="flex items-center gap-1 text-xs text-destructive">
                                    <AlertTriangle className="size-3" /> {t(`mockupFlow.toneMissing.${tone}` as TranslationKey)}
                                  </span>
                                ))}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </Section>
              {runPairs.length > 0 && run && (
                <div ref={runRef} className="scroll-mt-20">
                  <Section step={t("mockupFlow.runStep")} title={t(run.auto ? "mockupFlow.runTitleAuto" : "mockupFlow.runTitleManual")}>
                    <MockupRun targetShopId={targetShopId} key={run.id} pairs={runPairs} auto={run.auto} onBusyChange={onRunBusy} onResults={setRunResults} />
                    {showContinue && runResults && (
                      <div className="mt-4 space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-4" data-testid="run-continue">
                        <p className="flex items-center gap-2 text-sm font-medium">
                          <CheckCircle2 className="size-4 text-primary" />
                          {t("mockupFlow.draftsReady", { count: runResults.listingIds.length })}
                        </p>
                        {runResults.failed > 0 && (
                          <p className="text-xs text-muted-foreground">{t("mockupFlow.someFailed", { count: runResults.failed })}</p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {wizard ? (
                            <Button type="button" onClick={() => continueToText(runResults.listingIds, runSkuIds)}>
                              {t("mockupFlow.continueToText")} <ArrowRight />
                            </Button>
                          ) : (
                            <>
                              <Link href="/listings?view=table&sync=unsynced" className={buttonVariants()}>
                                {t("mockupRun.openInTable")}
                              </Link>
                              <Link href={buildWizardHref({ step: "text", section: selectedSectionId ?? undefined, skus: runSkuIds, listings: runResults.listingIds })} className={buttonVariants({ variant: "outline" })}>
                                {t("mockupFlow.continueInWizard")}
                              </Link>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </Section>
                </div>
              )}
            </>
          )}
        </div>

        {selectedSection && (
          <aside className="mt-6 lg:mt-0 lg:sticky lg:top-20">
            <Card>
              <CardHeader>
                <CardTitle>{t("mockupFlow.summary")}</CardTitle>
                <CardDescription>
                  {t("mockupFlow.combos", { designs: selectedDesigns.length, profiles: selectedProfiles.length, combos })}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
                  <dt className="text-muted-foreground">{t("mockupFlow.alreadyExists")}</dt>
                  <dd>{plan.existing}</dd>
                  <dt className="text-muted-foreground">{t("mockupFlow.colorMismatch")}</dt>
                  <dd>{plan.noColors.length}</dd>
                  <dt className="font-medium">{t("mockupFlow.toCreate")}</dt>
                  <dd className="font-semibold">{plan.toCreate.length}</dd>
                </dl>

                {plan.noColors.length > 0 && (
                  <details className="rounded-lg border p-2 text-xs">
                    <summary className="cursor-pointer font-medium">{t("mockupFlow.mismatchReasons")}</summary>
                    <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-muted-foreground">
                      {plan.noColors.slice(0, 100).map((s, i) => (
                        <li key={i}>
                          {s.designName} · {s.profileName}: {t(s.inkTone === "light" ? "mockupFlow.noColorsLight" : "mockupFlow.noColorsDark")}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {overLimit && (
                  <p className="text-xs text-destructive">
                    {t("mockupFlow.overLimit", { skus: MAX_SKUS_PER_CALL, profiles: MAX_PROFILES_PER_CALL, combos: MAX_COMBINATIONS_PER_CALL })}
                  </p>
                )}

                <details className="rounded-lg border p-2 text-xs">
                  <summary className="flex cursor-pointer items-center gap-1 font-medium">
                    <ChevronDown className="size-3.5" /> {t("mockupFlow.preview", { count: PREVIEW_LIMIT })}
                  </summary>
                  {plan.toCreate.length === 0 ? (
                    <p className="mt-2 text-muted-foreground">{t("mockupFlow.nothingToCreate")}</p>
                  ) : (
                    <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                      {plan.toCreate.slice(0, PREVIEW_LIMIT).map((item) => (
                        <li key={`${item.skuId}-${item.profileName}`} className="space-y-0.5">
                          <p className="font-medium leading-snug">{item.title}</p>
                          <p className="text-muted-foreground">
                            {t("mockupFlow.previewMeta", { profile: item.profileName, colors: item.colorCount, sizes: item.sizeCount })}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>

                {!googleConnected && (
                  <p className="flex items-start gap-1.5 text-xs text-destructive">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    <span>
                      {t("mockupFlow.driveRequired")}{" "}
                      <Link href="/settings" className="underline underline-offset-4">
                        {t("mockupFlow.goToSettings")}
                      </Link>
                    </span>
                  </p>
                )}
                {runOverLimit && <p className="text-xs text-destructive">{t("mockupFlow.runOverLimit", { max: maxPairs })}</p>}

                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <Checkbox checked={detailed} onCheckedChange={(v) => setDetailed(v === true)} className="mt-0.5" aria-label={t("mockupFlow.detailed")} />
                  <span>
                    <span className="block font-medium">{t("mockupFlow.detailed")}</span>
                    <span className="block text-xs text-muted-foreground">{t("mockupFlow.detailedHint")}</span>
                  </span>
                </label>
                <Button
                  type="button"
                  className="w-full"
                  busy={runBusy} disabled={!googleConnected || runPairsNow.length === 0 || runOverLimit || runBusy}
                  onClick={startRun}
                >
                  <ImagePlus />
                  {detailed ? t("mockupFlow.renderAndPick", { count: runPairsNow.length }) : t("mockupFlow.generateAndUpload", { count: runPairsNow.length })}
                </Button>
                <details className="rounded-lg border p-2 text-xs">
                  <summary className="cursor-pointer font-medium">{t("mockupFlow.otherOptions")}</summary>
                  <div className="mt-2 space-y-2">
                    <p className="text-muted-foreground">{t("mockupFlow.draftOnlyHint")}</p>
                    <Button type="button" variant="outline" className="w-full" disabled={submitDisabled} onClick={submit}>
                      <Wand2 />
                      {pending ? t("mockupFlow.creating") : t("mockupFlow.draftOnly", { count: plan.toCreate.length })}
                    </Button>
                  </div>
                </details>
              </CardContent>
            </Card>
          </aside>
        )}
      </div>
    </div>
  );
}

function ResultCard({
  result,
  onNewSelection,
  wizard,
  onContinue,
}: {
  result: Result;
  onNewSelection: () => void;
  wizard: boolean;
  onContinue?: () => void;
}) {
  const t = useT();
  const reasons = [
    ...result.skippedNoColors.map((s) => ({ ...s, text: s.reason })),
    ...result.failed.map((s) => ({ ...s, text: s.reason })),
  ];
  return (
    <Card className="border-primary/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-5 text-primary" /> {t("mockupFlow.result.title")}
        </CardTitle>
        <CardDescription>{t("mockupFlow.result.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm tabular-nums sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">{t("mockupFlow.result.created")}</dt>
            <dd className="text-lg font-semibold">{result.created}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("mockupFlow.result.existed")}</dt>
            <dd className="text-lg font-semibold">{result.skippedExisting}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("mockupFlow.colorMismatch")}</dt>
            <dd className="text-lg font-semibold">{result.skippedNoColors.length}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("mockupFlow.result.errors")}</dt>
            <dd className="text-lg font-semibold">{result.failed.length}</dd>
          </div>
        </dl>

        {reasons.length > 0 && (
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
            {reasons.slice(0, 100).map((s, i) => (
              <li key={i}>
                {s.designName} · {s.profileName}: {s.text}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          {wizard && onContinue && result.ids.length > 0 ? (
            <Button type="button" onClick={onContinue}>
              {t("mockupFlow.continueToText")} <ArrowRight />
            </Button>
          ) : (
            <Link href="/listings?view=table&sync=unsynced" className={buttonVariants()}>
              {t("mockupRun.openInTable")}
            </Link>
          )}
          <Button type="button" variant="outline" onClick={onNewSelection}>
            {t("mockupFlow.result.newSelection")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
