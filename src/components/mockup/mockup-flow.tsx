"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, ChevronDown, Wand2 } from "lucide-react";
import { createDraftsAction } from "@/app/(dashboard)/mockup/actions";
import { DesignGrid, type DesignSelection } from "@/components/designs/design-grid";
import type { DesignCardDTO } from "@/components/designs/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { buildListingTitle } from "@/lib/mockup/title";
import { MAX_COMBINATIONS_PER_CALL, MAX_DESIGNS_PER_CALL, MAX_PROFILES_PER_CALL, type CreateDraftsOutcome } from "@/lib/mockup/types";
import { compatibleColors } from "@/lib/profiles/colors";
import type { ColorOption, InkTone } from "@/lib/profiles/types";
import { cn } from "cn";

export type MockupNiche = {
  id: string;
  name: string;
  designCount: number;
  /** ISO tarih metni */
  lastSyncedAt: string | null;
};

export type MockupProfile = {
  id: string;
  name: string;
  titleSuffix: string;
  minPriceCents: number;
  maxPriceCents: number;
  sizeCount: number;
  colors: ColorOption[];
};

type Props = {
  niches: MockupNiche[];
  selectedNicheId: string | null;
  designs: DesignCardDTO[];
  profiles: MockupProfile[];
};

type Result = CreateDraftsOutcome;

const PREVIEW_LIMIT = 50;
const EMPTY_SET: ReadonlySet<string> = new Set();

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

const dateFmt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" });

function noColorsReason(inkTone: InkTone): string {
  return inkTone === "light" ? "açık mürekkepli tasarım, profilde koyu renk yok" : "koyu mürekkepli tasarım, profilde açık renk yok";
}

type PlannedItem = { designId: string; designName: string; profileName: string; title: string; colorCount: number; sizeCount: number };

/** Ozet icin plan: istemcide hesaplanir; sunucu islemde her seyi yeniden kontrol eder. */
function buildPlan(designs: DesignCardDTO[], profiles: MockupProfile[]) {
  let existing = 0;
  const toCreate: PlannedItem[] = [];
  const noColors: { designName: string; profileName: string; reason: string }[] = [];

  for (const d of designs) {
    for (const p of profiles) {
      if (d.listedProfileIds.includes(p.id)) {
        existing++;
        continue;
      }
      const colors = compatibleColors(p.colors, d.inkTone);
      if (p.colors.length > 0 && colors.length === 0) {
        noColors.push({ designName: d.displayName, profileName: p.name, reason: noColorsReason(d.inkTone) });
        continue;
      }
      toCreate.push({
        designId: d.id,
        designName: d.displayName,
        profileName: p.name,
        title: buildListingTitle(d.displayName, p.titleSuffix),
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
        <CardDescription className="text-xs font-medium uppercase tracking-wide">{step}</CardDescription>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function MockupFlow({ niches, selectedNicheId, designs, profiles }: Props) {
  const [hideListed, setHideListed] = useState(false);
  const [designSel, setDesignSel] = useState<{ nicheId: string | null; ids: Set<string> }>({ nicheId: null, ids: new Set() });
  const [profileIds, setProfileIds] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();

  const visibleDesigns = useMemo(
    () =>
      hideListed && profiles.length > 0
        ? designs.filter((d) => !profiles.every((p) => d.listedProfileIds.includes(p.id)))
        : designs,
    [designs, profiles, hideListed],
  );

  // Secim yalnizca bu nise aittir; nis degisince onceki secim kendiliginden gecersiz olur.
  const rawSelected = designSel.nicheId === selectedNicheId ? designSel.ids : EMPTY_SET;
  const selectedDesigns = useMemo(() => visibleDesigns.filter((d) => rawSelected.has(d.id)), [visibleDesigns, rawSelected]);
  const effectiveSelected = useMemo(() => new Set(selectedDesigns.map((d) => d.id)), [selectedDesigns]);
  const selectedProfiles = useMemo(() => profiles.filter((p) => profileIds.has(p.id)), [profiles, profileIds]);

  const plan = useMemo(() => buildPlan(selectedDesigns, selectedProfiles), [selectedDesigns, selectedProfiles]);
  const combos = selectedDesigns.length * selectedProfiles.length;
  const overLimit =
    selectedDesigns.length > MAX_DESIGNS_PER_CALL ||
    selectedProfiles.length > MAX_PROFILES_PER_CALL ||
    combos > MAX_COMBINATIONS_PER_CALL;

  const selection: DesignSelection = {
    selectedIds: effectiveSelected,
    onChange: (next) => setDesignSel({ nicheId: selectedNicheId, ids: next }),
  };

  function toggleProfile(id: string, on: boolean) {
    setProfileIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function submit() {
    const designIds = selectedDesigns.map((d) => d.id);
    const ids = selectedProfiles.map((p) => p.id);
    startTransition(async () => {
      const res = await createDraftsAction({ designIds, profileIds: ids });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const { ok: _ok, ...outcome } = res;
      void _ok;
      setResult(outcome);
      setDesignSel({ nicheId: selectedNicheId, ids: new Set() });
      setProfileIds(new Set());
      toast.success(`${outcome.created} taslak oluşturuldu`);
    });
  }

  function resetResult() {
    setResult(null);
  }

  const selectedNiche = niches.find((n) => n.id === selectedNicheId) ?? null;
  const submitDisabled = pending || plan.toCreate.length === 0 || overLimit;

  return (
    <div className="space-y-6">
      {result && <ResultCard result={result} onNewSelection={resetResult} />}

      <Section step="Adım 1 – Niş" title="Niş seçin">
        {niches.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-6 text-sm">
            <p className="font-medium">Aktif niş yok.</p>
            <p className="text-muted-foreground">
              Tasarımlar Google Drive klasörlerinden gelir. Drive servis hesabını{" "}
              <Link href="/settings" className="underline underline-offset-4">
                Ayarlar
              </Link>
              &apos;dan bağlayın, sonra{" "}
              <Link href="/niches" className="underline underline-offset-4">
                Nişler
              </Link>
              &apos;den senkronize edin.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {niches.map((n) => {
              const isSelected = n.id === selectedNicheId;
              return (
                <Link
                  key={n.id}
                  href={`/mockup?niche=${encodeURIComponent(n.id)}`}
                  scroll={false}
                  aria-current={isSelected ? "true" : undefined}
                  className={cn(
                    "flex flex-col gap-1 rounded-xl border p-4 transition-colors hover:bg-muted",
                    isSelected && "ring-2 ring-primary",
                  )}
                >
                  <span className="font-medium">{n.name}</span>
                  <span className="text-sm text-muted-foreground tabular-nums">{n.designCount} tasarım</span>
                  <span className="text-xs text-muted-foreground">
                    Son senkronizasyon: {n.lastSyncedAt ? dateFmt.format(new Date(n.lastSyncedAt)) : "Hiç"}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </Section>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-6">
          {!selectedNiche ? (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              Tasarım ve profil adımları için önce bir niş seçin.
            </div>
          ) : (
            <>
              <Section step="Adım 2 – Tasarımlar" title={`${selectedNiche.name} tasarımları`}>
                {designs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Bu nişte eksik olmayan tasarım yok.{" "}
                    <Link href={`/niches/${selectedNiche.id}`} className="underline underline-offset-4">
                      Nişe git
                    </Link>
                  </p>
                ) : (
                  <div className="space-y-4">
                    <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={hideListed}
                        onCheckedChange={(v) => setHideListed(v === true)}
                        aria-label="Tüm profillerle listelenmişleri gizle"
                      />
                      Tüm profillerle listelenmişleri gizle
                    </label>
                    {visibleDesigns.length === 0 ? (
                      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                        Tüm tasarımlar zaten her profilde listelenmiş.
                      </p>
                    ) : (
                      <DesignGrid designs={visibleDesigns} selection={selection} />
                    )}
                  </div>
                )}
              </Section>

              <Section step="Adım 3 – Profiller" title="Profil seçin">
                {profiles.length === 0 ? (
                  <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-6 text-sm">
                    <p className="text-muted-foreground">Aktif profil yok.</p>
                    <Link href="/profiles" className={buttonVariants({ variant: "outline", size: "sm" })}>
                      Profillere git
                    </Link>
                  </div>
                ) : (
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
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(v) => toggleProfile(p.id, v === true)}
                            className="mt-0.5"
                          />
                          <span className="min-w-0 space-y-0.5">
                            <span className="block truncate font-medium">{p.name}</span>
                            <span className="block text-xs text-muted-foreground tabular-nums">
                              {p.minPriceCents === p.maxPriceCents
                                ? usd(p.minPriceCents)
                                : `${usd(p.minPriceCents)}–${usd(p.maxPriceCents)}`}
                              {" · "}
                              {p.colors.length === 0 ? "renk yok" : `${light} açık / ${dark} koyu`}
                              {" · "}
                              {p.sizeCount} beden
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </Section>
            </>
          )}
        </div>

        {selectedNiche && (
          <aside className="mt-6 lg:mt-0 lg:sticky lg:top-20">
            <Card>
              <CardHeader>
                <CardTitle>Özet</CardTitle>
                <CardDescription>
                  {selectedDesigns.length} tasarım × {selectedProfiles.length} profil = {combos} kombinasyon
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
                  <dt className="text-muted-foreground">Zaten var (atlanır)</dt>
                  <dd>{plan.existing}</dd>
                  <dt className="text-muted-foreground">Renk uyumsuz (atlanır)</dt>
                  <dd>{plan.noColors.length}</dd>
                  <dt className="font-medium">Oluşturulacak taslak</dt>
                  <dd className="font-semibold">{plan.toCreate.length}</dd>
                </dl>

                {plan.noColors.length > 0 && (
                  <details className="rounded-lg border p-2 text-xs">
                    <summary className="cursor-pointer font-medium">Renk uyumsuzluğu nedenleri</summary>
                    <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-muted-foreground">
                      {plan.noColors.slice(0, 100).map((s, i) => (
                        <li key={i}>
                          {s.designName} · {s.profileName}: {s.reason}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {overLimit && (
                  <p className="text-xs text-destructive">
                    Bir seferde en fazla {MAX_DESIGNS_PER_CALL} tasarım, {MAX_PROFILES_PER_CALL} profil ve{" "}
                    {MAX_COMBINATIONS_PER_CALL} kombinasyon oluşturulabilir.
                  </p>
                )}

                <details className="rounded-lg border p-2 text-xs">
                  <summary className="flex cursor-pointer items-center gap-1 font-medium">
                    <ChevronDown className="size-3.5" /> Önizleme (ilk {PREVIEW_LIMIT})
                  </summary>
                  {plan.toCreate.length === 0 ? (
                    <p className="mt-2 text-muted-foreground">Oluşturulacak taslak yok.</p>
                  ) : (
                    <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                      {plan.toCreate.slice(0, PREVIEW_LIMIT).map((item) => (
                        <li key={`${item.designId}-${item.profileName}`} className="space-y-0.5">
                          <p className="font-medium leading-snug">{item.title}</p>
                          <p className="text-muted-foreground">
                            {item.profileName} · {item.colorCount} renk · {item.sizeCount} beden
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>

                <Button type="button" className="w-full" disabled={submitDisabled} onClick={submit}>
                  <Wand2 />
                  {pending ? "Oluşturuluyor..." : `Taslakları Oluştur (${plan.toCreate.length})`}
                </Button>
              </CardContent>
            </Card>
          </aside>
        )}
      </div>
    </div>
  );
}

function ResultCard({ result, onNewSelection }: { result: Result; onNewSelection: () => void }) {
  const reasons = [...result.skippedNoColors, ...result.failed];
  return (
    <Card className="border-primary/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-5 text-primary" /> Taslaklar işlendi
        </CardTitle>
        <CardDescription>
          Oluşturulan taslaklar yerel olarak kaydedildi; Etsy&apos;ye henüz gönderilmedi.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm tabular-nums sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">Oluşturuldu</dt>
            <dd className="text-lg font-semibold">{result.created}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Zaten vardı</dt>
            <dd className="text-lg font-semibold">{result.skippedExisting}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Renk uyumsuz</dt>
            <dd className="text-lg font-semibold">{result.skippedNoColors.length}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Hata</dt>
            <dd className="text-lg font-semibold">{result.failed.length}</dd>
          </div>
        </dl>

        {reasons.length > 0 && (
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
            {reasons.slice(0, 100).map((s, i) => (
              <li key={i}>
                {s.designName} · {s.profileName}: {s.reason}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          <Link href="/bulk?filter=unsynced" className={buttonVariants()}>
            Toplu Düzenle&apos;de aç
          </Link>
          <Button type="button" variant="outline" onClick={onNewSelection}>
            Yeni seçim
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
