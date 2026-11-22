"use client";

import Link from "next/link";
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
import { SingleSelect } from "@/components/profiles/multi-select";
import { groupPlanByColor, missingColors, planAutoMatch, sortLinks, type ProfileLinkDTO } from "@/lib/mockup-library/matching";
import { EMPTY_FILTERS, effectiveColorValue, filterMockups, type LibraryFilters, type LibraryMockupDTO, type LibraryState } from "@/lib/mockup-library/types";
import { mediaThumbUrl } from "@/lib/profile-media/client";
import type { ColorOption } from "@/lib/profiles/types";
import { cn } from "@/lib/utils";
import { Section } from "./form-parts";

/** Tum urun icin tek kova (profilde renk varyasyonu yoksa). */
const ALL = "Tüm ürün";

function Badges({ m }: { m: LibraryMockupDTO }) {
  const items: { t: string; kind: string }[] = [
    ...(m.garmentType ? [{ t: m.garmentType, kind: "tür" }] : []),
    ...m.genders.map((t) => ({ t, kind: "cinsiyet" })),
    ...m.placements.map((t) => ({ t, kind: "yer" })),
    ...m.views.map((t) => ({ t, kind: "görünüm" })),
    ...(m.viewNote ? [{ t: m.viewNote, kind: "açıklama" }] : []),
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
        <img src={mediaThumbUrl(m.id, 400)} alt={m.fileName} loading="lazy" className="size-full object-contain" onError={() => setBroken(true)} />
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
  const sameName = targetColor ? colors.find((c) => c.name.toLocaleLowerCase("tr") === targetColor.toLocaleLowerCase("tr")) : undefined;
  const [filters, setFilters] = useState<LibraryFilters>({ ...EMPTY_FILTERS, color: sameName?.id ?? "" });
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const used = (pick: (m: LibraryMockupDTO) => string[]) => [...new Set(mockups.flatMap(pick))].map((v) => ({ value: v, label: v }));
  const needle = q.trim().toLocaleLowerCase("tr");
  const visible = filterMockups(mockups, filters).filter((m) => !needle || `${m.fileName} ${m.colorName} ${m.viewNote} ${m.garmentType}`.toLocaleLowerCase("tr").includes(needle));
  const differing = targetColor ? [...sel].filter((id) => mockups.find((m) => m.id === id)?.colorName !== targetColor).length : 0;
  const patch = (p: Partial<LibraryFilters>) => setFilters((f) => ({ ...f, ...p }));

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl" data-testid="mockup-picker">
        <DialogHeader>
          <DialogTitle>Mockup bağla: {bucketLabel}</DialogTitle>
          <DialogDescription>
            Kütüphaneden seçilen mockup&apos;lar bu renge bağlanır. Mockup&apos;ın rengi farklıysa bağlantı elle eşleştirme olarak saklanır; mockup üretimi bu mockup&apos;ı bu renk için kullanır.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-end gap-3" data-testid="picker-filters">
          <div className="space-y-1.5">
            <Label htmlFor="pk-q">Ara</Label>
            <Input id="pk-q" className="w-44" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, renk, açıklama" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-color">Renk</Label>
            <SingleSelect id="pk-color" className="w-40" value={filters.color} onChange={(v) => patch({ color: v })} options={colors.map((c) => ({ value: c.id, label: c.name }))} clearLabel="Hepsi" placeholder="Hepsi" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-garment">Tişört türü</Label>
            <SingleSelect id="pk-garment" className="w-40" value={filters.garmentType} onChange={(v) => patch({ garmentType: v })} options={used((m) => (m.garmentType ? [m.garmentType] : []))} clearLabel="Hepsi" placeholder="Hepsi" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-gender">Cinsiyet</Label>
            <SingleSelect id="pk-gender" className="w-40" value={filters.gender} onChange={(v) => patch({ gender: v })} options={used((m) => m.genders)} clearLabel="Hepsi" placeholder="Hepsi" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-place">Tasarım yeri</Label>
            <SingleSelect id="pk-place" className="w-40" value={filters.placement} onChange={(v) => patch({ placement: v })} options={used((m) => m.placements)} clearLabel="Hepsi" placeholder="Hepsi" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-view">Görünüm</Label>
            <SingleSelect id="pk-view" className="w-40" value={filters.view} onChange={(v) => patch({ view: v })} options={used((m) => m.views)} clearLabel="Hepsi" placeholder="Hepsi" />
          </div>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {visible.length} / {mockups.length} mockup
          </span>
        </div>
        {visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Süzgeçlere uyan mockup yok.</p>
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
                      aria-label={`${m.fileName} seç`}
                    />
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">
                      <ShadeDot shade={m.shade} />
                      <span className="truncate" title={m.fileName}>{m.colorName}</span>
                    </span>
                  </label>
                  <Thumb m={m} />
                  <Badges m={m} />
                  {where ? (
                    <p className="text-[11px] text-muted-foreground">Zaten bağlı: {where}</p>
                  ) : m.status !== "uploaded" ? (
                    <p className="text-[11px] text-destructive">Yüklenmemiş; bağlanamaz</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {differing > 0 && targetColor && (
          <p className="rounded-md bg-amber-500/10 p-2 text-xs" data-testid="picker-override-note">
            {differing} mockup&apos;ın rengi &quot;{targetColor}&quot; değil; elle eşleştirilecek (profil rengi olarak &quot;{targetColor}&quot; saklanır).
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Vazgeç
          </Button>
          <Button type="button" disabled={busy || sel.size === 0} onClick={() => onLink([...sel])} data-testid="picker-confirm">
            <Link2 /> {sel.size > 0 ? `${sel.size} mockup bağla` : "Mockup seçin"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Bolum -----------------------------------------------------------------------------------------

/**
 * Profil "Boş mockup eşleştirme" sekmesi: renk başına bağlı kütüphane mockup'ları (kaldır, sırala), "Ekle" seçici, aynı adlı öneri
 * ve "Otomatik eşleştir". Bağlantılar anında kaydedilir (formun Kaydet düğmesinden bağımsız). Renk varyasyonu yoksa tek "Tüm ürün" kovası.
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
  const [busy, setBusy] = useState(false);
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
      <Section id="bos-mockup-eslestirme" title="Boş mockup eşleştirme" description="Profilin renklerini kütüphanedeki boş mockup'larla eşleştirir.">
        <p className="text-sm text-muted-foreground" data-testid="links-needs-save">
          Önce profili kaydedin; ardından bu sekmeden kütüphane mockup&apos;larını renklere bağlayabilirsiniz.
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
    : [{ key: ALL, color: null, label: ALL }];
  const inBucket = (color: string | null) => sorted.filter((l) => color === null || effective(l) === color);
  const orphans = hasColors ? sorted.filter((l) => !colorValues.includes(effective(l))) : [];
  const linkedLabel = (m: LibraryMockupDTO): string | undefined => {
    const l = links.find((x) => x.mockupId === m.id);
    return l ? (hasColors ? effective(l) : ALL) : undefined;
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
            aria-label={l.isPrimary ? `${m.fileName} ana görsel işaretini kaldır` : `${m.fileName} ana görsel yap`}
            aria-pressed={l.isPrimary === true}
            title={l.isPrimary ? "Ana görsel (ilanda ilk sırada). Kaldırmak için tıklayın." : "Ana görsel yap: bu renkte mockup sayfasında ilanın ilk görseli olur"}
            disabled={busy}
            onClick={() => void run(() => setLinkPrimaryAction(pid, m.id, !l.isPrimary), () => (l.isPrimary ? "Ana görsel işareti kaldırıldı." : "Ana görsel olarak işaretlendi."))}
            data-testid="primary-toggle"
          >
            <Star className={cn(l.isPrimary && "fill-current")} />
          </Button>
          <Button type="button" size="icon-xs" variant="outline" className="absolute right-1 top-1 bg-background/90 text-destructive" aria-label={`${m.fileName} bağlantısını kaldır`} disabled={busy} onClick={() => void run(() => unlinkMockupAction(pid, m.id))} data-testid="unlink">
            <X />
          </Button>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium" title={m.fileName}>
            <ShadeDot shade={m.shade} />
            <span className="truncate">{m.colorName}</span>
          </span>
          <span className="flex shrink-0 gap-0.5">
            <Button type="button" size="icon-xs" variant="ghost" aria-label="Yukarı al" disabled={busy || idx === 0} onClick={() => void run(() => moveLinkAction(pid, m.id, "up"))}>
              <ArrowUp />
            </Button>
            <Button type="button" size="icon-xs" variant="ghost" aria-label="Aşağı al" disabled={busy || idx === total - 1} onClick={() => void run(() => moveLinkAction(pid, m.id, "down"))}>
              <ArrowDown />
            </Button>
          </span>
        </div>
        <Badges m={m} />
        {diff && (
          <p className="text-[11px] text-muted-foreground" data-testid="override-note">
            Elle eşleştirildi (mockup rengi: {m.colorName})
          </p>
        )}
        {m.status !== "uploaded" ? <p className="text-[11px] text-destructive">Yüklenmemiş; mockup üretiminde kullanılmaz</p> : m.printAreas.length === 0 ? <p className="text-[11px] text-destructive">Baskı kutusu yok</p> : null}
      </li>
    );
  }

  const pickerMockups = mockups;

  return (
    <Section
      id="bos-mockup-eslestirme"
      title="Boş mockup eşleştirme"
      description="Her renge kütüphanedeki boş mockup'lar bağlanır; mockup üretimi bu bağlantıları kullanır. Yükleme, düzenleme ve baskı kutuları Boş Mockuplar sayfasındadır. Bağlantılar anında kaydedilir. Yıldız (Ana görsel): bu profilde, renk başına bir mockup ilanın ilk görseli olur. Tişört türü dolu bir mockup yalnızca bedenleri o türle başlayan profillerde kullanılır (örn. Long Sleeve / M); türü boş mockup her yerde kullanılır."
    >
      <div className="flex flex-wrap items-center gap-2">
        {hasColors && (
          <Button type="button" size="sm" variant="outline" disabled={busy || plan.length === 0} onClick={() => setAutoOpen(true)} data-testid="auto-match">
            <Wand2 /> Otomatik eşleştir{plan.length > 0 ? ` (${plan.length} yeni bağlantı)` : ""}
          </Button>
        )}
        {hasColors && plan.length === 0 && <span className="text-xs text-muted-foreground">Adı renkle aynı olup bağlı olmayan mockup yok.</span>}
        <Link href="/bos-mockuplar" className="ml-auto text-sm text-primary hover:underline" data-testid="library-link">
          Boş Mockuplar sayfasında yükle / düzenle
        </Link>
      </div>

      {!hasColors && (
        <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
          Bu profilde renk varyasyonu yok; mockup&apos;lar tüm ürüne bağlanır. Renk bazlı eşleştirme için Varyasyonlar sekmesinde bir varyasyonu &quot;renk varyasyonu&quot; olarak işaretleyin.
        </p>
      )}
      {missing.length > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm" data-testid="missing-colors">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Yüklenmiş boş mockup&apos;ı olmayan {missing.length} renk var: <span className="font-medium">{missing.join(", ")}</span>. Bu renkler için mockup üretilemez.
          </span>
        </p>
      )}
      {mockups.length === 0 && (
        <p className="text-sm text-muted-foreground" data-testid="empty-library">
          Kütüphane boş. Önce <Link href="/bos-mockuplar" className="text-primary hover:underline">Boş Mockuplar</Link> sayfasından mockup yükleyin.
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
                {b.shade && <span className="text-xs font-normal text-muted-foreground">({b.shade === "light" ? "açık" : "koyu"} renk)</span>}
                <span className="text-xs font-normal text-muted-foreground tabular-nums">{list.length} bağlı</span>
                {hasColors && uploaded === 0 && (
                  <span className="flex items-center gap-1 text-xs font-normal text-amber-700 dark:text-amber-400" data-testid="group-missing">
                    <AlertTriangle className="size-3.5" /> Bu renk için yüklenmiş mockup yok
                  </span>
                )}
                <span className="ml-auto flex items-center gap-2">
                  {suggestion && (
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void run(() => linkMockupsAction(pid, b.color, suggestion.mockupIds), (n) => `${n} mockup bağlandı.`)}
                      data-testid="suggest-chip"
                    >
                      <Wand2 /> Aynı adlı {suggestion.mockupIds.length} mockup — bağla
                    </Button>
                  )}
                  <Button type="button" size="xs" variant="outline" disabled={busy || mockups.length === 0} onClick={() => setPicker({ color: b.color, label: b.label })} data-testid="add-mockup">
                    <Plus /> Ekle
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
              <AlertTriangle className="size-4" /> Rengi profilde olmayan bağlantılar
              <span className="text-xs font-normal text-muted-foreground">Bu mockup&apos;lar mockup üretiminde kullanılmaz. Bir renge atayın ya da kaldırın.</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {orphans.map((l, i) => (
                <div key={l.mockupId} className="space-y-1.5">
                  <ul>{card(l, i, orphans.length)}</ul>
                  <SingleSelect
                    className="w-full"
                    value=""
                    placeholder="Renge ata…"
                    onChange={(v) => v && void run(() => setLinkColorAction(pid, l.mockupId, v), () => `"${v}" rengine atandı.`)}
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
            void run(() => linkMockupsAction(pid, picker.color, ids), (n) => `${n} mockup bağlandı.`).then((ok) => {
              if (ok) setPicker(null);
            })
          }
        />
      )}

      <Dialog open={autoOpen} onOpenChange={(o) => !o && !busy && setAutoOpen(false)}>
        <DialogContent className="sm:max-w-lg" data-testid="auto-match-dialog">
          <DialogHeader>
            <DialogTitle>Otomatik eşleştir</DialogTitle>
            <DialogDescription>
              Adı profil rengiyle aynı olan (büyük/küçük harf fark etmez), yüklenmiş ve bu profile henüz bağlı olmayan kütüphane mockup&apos;ları bağlanır. {plan.length} yeni bağlantı oluşacak.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-60 space-y-1 overflow-y-auto text-sm" data-testid="auto-match-list">
            {planByColor.map((g) => (
              <li key={g.colorValue} className="flex justify-between gap-2 rounded-md bg-muted/50 px-2 py-1">
                <span className="font-medium">{g.colorValue}</span>
                <span className="text-muted-foreground tabular-nums">+{g.mockupIds.length} mockup</span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAutoOpen(false)}>
              Vazgeç
            </Button>
            <Button
              type="button"
              disabled={busy || plan.length === 0}
              onClick={() => void run(() => autoMatchAction(pid, colorValues), (n) => `${n} bağlantı oluşturuldu.`).then((ok) => ok && setAutoOpen(false))}
              data-testid="auto-match-confirm"
            >
              <Wand2 /> Uygula
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
