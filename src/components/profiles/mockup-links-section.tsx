"use client";

import { useBusyState } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, ImagePlus, Link2, Plus, Star, Wand2, X } from "lucide-react";
import {
  autoMatchAction,
  linkMockupsAction,
  moveLinkAction,
  setLinkColorAction,
  setLinkPrimaryAction,
  unlinkMockupAction,
  type LinkResult,
} from "@/app/(dashboard)/profiles/mockup-link-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { useValueLabel } from "@/lib/mockups/use-value-label";
import { SingleSelect } from "@/components/profiles/multi-select";
import { groupPlanByColor, missingColors, planAutoMatch, sortLinks, type ProfileLinkDTO } from "@/lib/mockup-library/matching";
import { EMPTY_FILTERS, effectiveColorValue, filterMockups, type LibraryFilters, type LibraryMockupDTO, type LibraryState } from "@/lib/mockup-library/types";
import { mediaThumbUrl, PREVIEW_PX } from "@/lib/profile-media/client";
import type { ColorOption } from "@/lib/profiles/types";
import { cn } from "@/lib/utils";
import { Section } from "./form-parts";

/** Tum urun icin tek kova (profilde renk varyasyonu yoksa); anahtar sabit, gorunen etiket cevrilir. */
const ALL = "__all__";

function Badges({ m }: { m: LibraryMockupDTO }) {
  const t = useT();
  const label = useValueLabel();
  const items: { t: string; kind: string }[] = [
    ...(m.garmentType ? [{ t: m.garmentType, kind: t("plinks.kindType") }] : []),
    ...m.genders.map((g) => ({ t: label(g), kind: t("plinks.kindGender") })),
    ...m.placements.map((g) => ({ t: label(g), kind: t("plinks.kindPlacement") })),
    ...m.views.map((g) => ({ t: g, kind: t("plinks.kindView") })),
    ...(m.viewNote ? [{ t: m.viewNote, kind: t("plinks.kindNote") }] : []),
  ];
  if (items.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((b, i) => (
        <span key={`${b.kind}-${b.t}-${i}`} title={b.kind} className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
          {b.t}
        </span>
      ))}
    </span>
  );
}

function Thumb({ m }: { m: Pick<LibraryMockupDTO, "id" | "status" | "fileName"> }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-muted">
      {m.status === "uploaded" && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaThumbUrl(m.id, PREVIEW_PX)} alt={m.fileName} loading="lazy" className="size-full object-contain" onError={() => setBroken(true)} />
      ) : (
        <ImagePlus className="size-6 text-muted-foreground" />
      )}
    </div>
  );
}

function ShadeDot({ shade }: { shade: ColorOption["shade"] }) {
  return <span aria-hidden className={cn("inline-block size-3 shrink-0 rounded-full border", shade === "light" ? "bg-white" : "bg-neutral-900")} />;
}

// --- Mockup secici (dialog) ----------------------------------------------------------------------

function PickerDialog({
  bucketLabel,
  targetColor,
  mockups,
  colors,
  linkedTo,
  busy,
  onClose,
  onLink,
}: {
  bucketLabel: string;
  /** Baglanacak profil rengi (null: tum urun) */
  targetColor: string | null;
  mockups: LibraryMockupDTO[];
  colors: LibraryState["colors"];
  /** mockup kimligi -> bagli oldugu profil rengi etiketi */
  linkedTo: ReadonlyMap<string, string>;
  busy: boolean;
  onClose: () => void;
  onLink: (ids: string[]) => void;
}) {
  const t = useT();
  const sameName = targetColor ? colors.find((c) => c.name.toLocaleLowerCase("tr") === targetColor.toLocaleLowerCase("tr")) : undefined;
  const [filters, setFilters] = useState<LibraryFilters>({ ...EMPTY_FILTERS, color: sameName?.id ?? "" });
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const valueLabel = useValueLabel();
  const used = (pick: (m: LibraryMockupDTO) => string[]) => [...new Set(mockups.flatMap(pick))].map((v) => ({ value: v, label: valueLabel(v) }));
  const needle = q.trim().toLocaleLowerCase("tr");
  const visible = filterMockups(mockups, filters).filter((m) => !needle || `${m.fileName} ${m.colorName} ${m.viewNote} ${m.garmentType}`.toLocaleLowerCase("tr").includes(needle));
  const differing = targetColor ? [...sel].filter((id) => mockups.find((m) => m.id === id)?.colorName !== targetColor).length : 0;
  const patch = (p: Partial<LibraryFilters>) => setFilters((f) => ({ ...f, ...p }));

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl" data-testid="mockup-picker">
        <DialogHeader>
          <DialogTitle>{t("plinks.pickerTitle", { bucket: bucketLabel })}</DialogTitle>
          <DialogDescription>
            {t("plinks.pickerDesc")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-end gap-3" data-testid="picker-filters">
          <div className="space-y-1.5">
            <Label htmlFor="pk-q">{t("plinks.search")}</Label>
            <Input id="pk-q" className="w-44" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("plinks.searchPlaceholder")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-color">{t("plinks.color")}</Label>
            <SingleSelect id="pk-color" className="w-40" value={filters.color} onChange={(v) => patch({ color: v })} options={colors.map((c) => ({ value: c.id, label: c.name }))} clearLabel={t("plinks.all")} placeholder={t("plinks.all")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-garment">{t("plinks.garment")}</Label>
            <SingleSelect id="pk-garment" className="w-40" value={filters.garmentType} onChange={(v) => patch({ garmentType: v })} options={used((m) => (m.garmentType ? [m.garmentType] : []))} clearLabel={t("plinks.all")} placeholder={t("plinks.all")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-gender">{t("plinks.gender")}</Label>
            <SingleSelect id="pk-gender" className="w-40" value={filters.gender} onChange={(v) => patch({ gender: v })} options={used((m) => m.genders)} clearLabel={t("plinks.all")} placeholder={t("plinks.all")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-place">{t("plinks.placement")}</Label>
            <SingleSelect id="pk-place" className="w-40" value={filters.placement} onChange={(v) => patch({ placement: v })} options={used((m) => m.placements)} clearLabel={t("plinks.all")} placeholder={t("plinks.all")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-view">{t("plinks.view")}</Label>
            <SingleSelect id="pk-view" className="w-40" value={filters.view} onChange={(v) => patch({ view: v })} options={used((m) => m.views)} clearLabel={t("plinks.all")} placeholder={t("plinks.all")} />
          </div>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {t("plinks.count", { visible: visible.length, total: mockups.length })}
          </span>
        </div>
        {visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("plinks.noMatch")}</p>
        ) : (
          <ul className="grid max-h-[50vh] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5" data-testid="picker-grid">
            {visible.map((m) => {
              const where = linkedTo.get(m.id);
              const checked = sel.has(m.id);
              return (
                <li key={m.id} className={cn("space-y-1.5 rounded-lg border p-2", where && "opacity-60", checked && "border-primary ring-1 ring-primary")} data-testid="picker-card" data-color={m.colorName}>
                  <label className="flex cursor-pointer items-center gap-2 text-xs">
                    <Checkbox
                      checked={checked}
                      disabled={Boolean(where) || m.status !== "uploaded"}
                      onCheckedChange={(v) => setSel((prev) => {
                        const next = new Set(prev);
                        if (v === true) next.add(m.id);
                        else next.delete(m.id);
                        return next;
                      })}
                      aria-label={t("plinks.selectAria", { name: m.fileName })}
                    />
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">
                      <ShadeDot shade={m.shade} />
                      <span className="truncate" title={m.fileName}>{m.colorName}</span>
                    </span>
                  </label>
                  <Thumb m={m} />
                  <Badges m={m} />
                  {where ? (
                    <p className="text-[11px] text-muted-foreground">{t("plinks.alreadyLinked", { where })}</p>
                  ) : m.status !== "uploaded" ? (
                    <p className="text-[11px] text-destructive">{t("plinks.notUploadedBlocked")}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {differing > 0 && targetColor && (
          <p className="rounded-md bg-amber-500/10 p-2 text-xs" data-testid="picker-override-note">
            {t("plinks.overrideNote", { count: differing, color: targetColor })}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("plinks.cancel")}
          </Button>
          <Button type="button" busy={busy} disabled={busy || sel.size === 0} onClick={() => onLink([...sel])} data-testid="picker-confirm">
            <Link2 /> {sel.size > 0 ? t("plinks.linkN", { count: sel.size }) : t("plinks.pickOne")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Bolum -----------------------------------------------------------------------------------------

/**
 * Profil "Boş mockup eşleştirme" sekmesi: renk başına bağlı kütüphane mockup'ları (kaldır, sırala), "Add" seçici, aynı adlı öneri
 * ve "Match automatically". Bağlantılar anında kaydedilir (formun Kaydet düğmesinden bağımsız). Renk varyasyonu yoksa tek "Whole product" kovası.
 */
export function MockupLinksSection({
  profileId,
  library,
  links,
  onLinks,
  colors,
}: {
  profileId: string | null;
  library: LibraryState | null;
  links: ProfileLinkDTO[];
  onLinks: (links: ProfileLinkDTO[]) => void;
  /** Formdaki (adli) renkler */
  colors: ColorOption[];
}) {
  const t = useT();
  const allLabel = t("plinks.allProduct");
  const [busy, setBusy] = useBusyState(false);
  const [picker, setPicker] = useState<{ color: string | null; label: string } | null>(null);
  const [autoOpen, setAutoOpen] = useState(false);

  const mockups = useMemo(() => library?.mockups ?? [], [library]);
  const byId = useMemo(() => new Map(mockups.map((m) => [m.id, m])), [mockups]);
  const colorValues = useMemo(() => colors.map((c) => c.value), [colors]);
  const sorted = useMemo(() => sortLinks(links).filter((l) => byId.has(l.mockupId)), [links, byId]);
  const linkedIds = useMemo(() => new Set(links.map((l) => l.mockupId)), [links]);
  const effective = (l: ProfileLinkDTO) => effectiveColorValue(l.colorValue, byId.get(l.mockupId)?.colorName ?? "");
  const hasColors = colors.length > 0;
  const plan = useMemo(() => planAutoMatch(colorValues, mockups, linkedIds), [colorValues, mockups, linkedIds]);
  const planByColor = useMemo(() => groupPlanByColor(plan), [plan]);
  const missing = useMemo(() => (hasColors ? missingColors(colorValues, links, byId) : []), [hasColors, colorValues, links, byId]);

  if (!profileId) {
    return (
      <Section id="bos-mockup-eslestirme" title={t("plinks.sectionTitle")} description={t("plinks.sectionShort")}>
        <p className="text-sm text-muted-foreground" data-testid="links-needs-save">
          {t("plinks.needsSave")}
        </p>
      </Section>
    );
  }

  function apply(res: LinkResult, okMessage?: (added: number) => string): boolean {
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    onLinks(res.data.links);
    if (okMessage) toast.success(okMessage(res.data.added ?? 0));
    return true;
  }

  async function run(fn: () => Promise<LinkResult>, okMessage?: (added: number) => string): Promise<boolean> {
    setBusy(true);
    try {
      return apply(await fn(), okMessage);
    } finally {
      setBusy(false);
    }
  }

  const pid = profileId;
  const buckets: { key: string; color: string | null; label: string; shade?: ColorOption["shade"] }[] = hasColors
    ? colors.map((c) => ({ key: c.value, color: c.value, label: c.value, shade: c.shade }))
    : [{ key: ALL, color: null, label: allLabel }];
  const inBucket = (color: string | null) => sorted.filter((l) => color === null || effective(l) === color);
  const orphans = hasColors ? sorted.filter((l) => !colorValues.includes(effective(l))) : [];
  const linkedLabel = (m: LibraryMockupDTO): string | undefined => {
    const l = links.find((x) => x.mockupId === m.id);
    return l ? (hasColors ? effective(l) : allLabel) : undefined;
  };
  const linkedTo = new Map(mockups.flatMap((m) => (linkedLabel(m) ? [[m.id, linkedLabel(m) as string] as const] : [])));

  function card(l: ProfileLinkDTO, idx: number, total: number) {
    const m = byId.get(l.mockupId);
    if (!m) return null;
    const diff = hasColors && effective(l) !== m.colorName;
    return (
      <li key={m.id} className="space-y-1.5 rounded-lg border p-2" data-testid="link-card" data-mockup={m.id}>
        <div className="relative">
          <Thumb m={m} />
          <Button
            type="button"
            size="icon-xs"
            variant="outline"
            className={cn("absolute left-1 top-1 bg-background/90", l.isPrimary && "text-amber-500")}
            aria-label={l.isPrimary ? t("plinks.primaryRemoveAria", { name: m.fileName }) : t("plinks.primarySetAria", { name: m.fileName })}
            aria-pressed={l.isPrimary === true}
            title={l.isPrimary ? t("plinks.primaryTitleOn") : t("plinks.primaryTitleOff")}
            disabled={busy}
            onClick={() => void run(() => setLinkPrimaryAction(pid, m.id, !l.isPrimary), () => (l.isPrimary ? t("plinks.primaryRemoved") : t("plinks.primarySet")))}
            data-testid="primary-toggle"
          >
            <Star className={cn(l.isPrimary && "fill-current")} />
          </Button>
          <Button type="button" size="icon-xs" variant="outline" className="absolute right-1 top-1 bg-background/90 text-destructive" aria-label={t("plinks.unlinkAria", { name: m.fileName })} disabled={busy} onClick={() => void run(() => unlinkMockupAction(pid, m.id))} data-testid="unlink">
            <X />
          </Button>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium" title={m.fileName}>
            <ShadeDot shade={m.shade} />
            <span className="truncate">{m.colorName}</span>
          </span>
          <span className="flex shrink-0 gap-0.5">
            <Button type="button" size="icon-xs" variant="ghost" aria-label={t("plinks.moveUp")} disabled={busy || idx === 0} onClick={() => void run(() => moveLinkAction(pid, m.id, "up"))}>
              <ArrowUp />
            </Button>
            <Button type="button" size="icon-xs" variant="ghost" aria-label={t("plinks.moveDown")} disabled={busy || idx === total - 1} onClick={() => void run(() => moveLinkAction(pid, m.id, "down"))}>
              <ArrowDown />
            </Button>
          </span>
        </div>
        <Badges m={m} />
        {diff && (
          <p className="text-[11px] text-muted-foreground" data-testid="override-note">
            {t("plinks.manual", { color: m.colorName })}
          </p>
        )}
        {m.status !== "uploaded" ? <p className="text-[11px] text-destructive">{t("plinks.notUploaded")}</p> : m.printAreas.length === 0 ? <p className="text-[11px] text-destructive">{t("plinks.noPrintArea")}</p> : null}
      </li>
    );
  }

  const pickerMockups = mockups;

  return (
    <Section
      id="bos-mockup-eslestirme"
      title={t("plinks.sectionTitle")}
      description={t("plinks.description")}
    >
      <div className="flex flex-wrap items-center gap-2">
        {hasColors && (
          <Button type="button" size="sm" variant="outline" disabled={busy || plan.length === 0} onClick={() => setAutoOpen(true)} data-testid="auto-match">
            <Wand2 /> {plan.length > 0 ? t("plinks.autoMatchN", { count: plan.length }) : t("plinks.autoMatch")}
          </Button>
        )}
        {hasColors && plan.length === 0 && <span className="text-xs text-muted-foreground">{t("plinks.noSameName")}</span>}
        <Link href="/mockup-templates" className="ml-auto text-sm text-primary hover:underline" data-testid="library-link">
          {t("plinks.libraryLink")}
        </Link>
      </div>

      {!hasColors && (
        <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
          {t("plinks.noColors")}
        </p>
      )}
      {missing.length > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm" data-testid="missing-colors">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {t("plinks.missingA", { count: missing.length })}<span className="font-medium">{missing.join(", ")}</span>{t("plinks.missingB")}
          </span>
        </p>
      )}
      {mockups.length === 0 && (
        <p className="text-sm text-muted-foreground" data-testid="empty-library">
          {t("plinks.emptyLibA")}<Link href="/mockup-templates" className="text-primary hover:underline">{t("plinks.emptyLibLink")}</Link>{t("plinks.emptyLibB")}
        </p>
      )}

      <div className="space-y-3">
        {buckets.map((b) => {
          const list = inBucket(b.color);
          const uploaded = list.filter((l) => byId.get(l.mockupId)?.status === "uploaded").length;
          const suggestion = b.color ? planByColor.find((g) => g.colorValue === b.color) : undefined;
          return (
            <div key={b.key} className="space-y-2 rounded-lg border p-3" data-testid="link-group" data-color={b.key}>
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {b.shade && <ShadeDot shade={b.shade} />} {b.label}
                {b.shade && <span className="text-xs font-normal text-muted-foreground">{t("plinks.shadeColor", { shade: b.shade === "light" ? t("plinks.shadeLight") : t("plinks.shadeDark") })}</span>}
                <span className="text-xs font-normal text-muted-foreground tabular-nums">{t("plinks.linkedCount", { count: list.length })}</span>
                {hasColors && uploaded === 0 && (
                  <span className="flex items-center gap-1 text-xs font-normal text-amber-700 dark:text-amber-400" data-testid="group-missing">
                    <AlertTriangle className="size-3.5" /> {t("plinks.groupMissing")}
                  </span>
                )}
                <span className="ml-auto flex items-center gap-2">
                  {suggestion && (
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void run(() => linkMockupsAction(pid, b.color, suggestion.mockupIds), (n) => t("plinks.linkedN", { count: n }))}
                      data-testid="suggest-chip"
                    >
                      <Wand2 /> {t("plinks.suggest", { count: suggestion.mockupIds.length })}
                    </Button>
                  )}
                  <Button type="button" size="xs" variant="outline" disabled={busy || mockups.length === 0} onClick={() => setPicker({ color: b.color, label: b.label })} data-testid="add-mockup">
                    <Plus /> {t("plinks.add")}
                  </Button>
                </span>
              </div>
              {list.length > 0 && (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">{list.map((l, i) => card(l, i, list.length))}</ul>
              )}
            </div>
          );
        })}

        {orphans.length > 0 && (
          <div className="space-y-2 rounded-lg border border-destructive/40 p-3" data-testid="link-orphans">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-destructive">
              <AlertTriangle className="size-4" /> {t("plinks.orphansTitle")}
              <span className="text-xs font-normal text-muted-foreground">{t("plinks.orphansHint")}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {orphans.map((l, i) => (
                <div key={l.mockupId} className="space-y-1.5">
                  <ul>{card(l, i, orphans.length)}</ul>
                  <SingleSelect
                    className="w-full"
                    value=""
                    placeholder={t("plinks.assignPlaceholder")}
                    onChange={(v) => v && void run(() => setLinkColorAction(pid, l.mockupId, v), () => t("plinks.assigned", { color: v }))}
                    options={colorValues.map((c) => ({ value: c, label: c }))}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {picker && (
        <PickerDialog
          bucketLabel={picker.label}
          targetColor={picker.color}
          mockups={pickerMockups}
          colors={library?.colors ?? []}
          linkedTo={linkedTo}
          busy={busy}
          onClose={() => setPicker(null)}
          onLink={(ids) =>
            void run(() => linkMockupsAction(pid, picker.color, ids), (n) => t("plinks.linkedN", { count: n })).then((ok) => {
              if (ok) setPicker(null);
            })
          }
        />
      )}

      <Dialog open={autoOpen} onOpenChange={(o) => !o && !busy && setAutoOpen(false)}>
        <DialogContent className="sm:max-w-lg" data-testid="auto-match-dialog">
          <DialogHeader>
            <DialogTitle>{t("plinks.autoTitle")}</DialogTitle>
            <DialogDescription>
              {t("plinks.autoDesc", { count: plan.length })}
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-60 space-y-1 overflow-y-auto text-sm" data-testid="auto-match-list">
            {planByColor.map((g) => (
              <li key={g.colorValue} className="flex justify-between gap-2 rounded-md bg-muted/50 px-2 py-1">
                <span className="font-medium">{g.colorValue}</span>
                <span className="text-muted-foreground tabular-nums">{t("plinks.autoCount", { count: g.mockupIds.length })}</span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAutoOpen(false)}>
              {t("plinks.cancel")}
            </Button>
            <Button
              type="button"
              busy={busy} disabled={busy || plan.length === 0}
              onClick={() => void run(() => autoMatchAction(pid, colorValues), (n) => t("plinks.autoDone", { count: n })).then((ok) => ok && setAutoOpen(false))}
              data-testid="auto-match-confirm"
            >
              <Wand2 /> {t("plinks.apply")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
