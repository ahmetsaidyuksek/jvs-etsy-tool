"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { Crown, Loader2, RefreshCw } from "lucide-react";
import { applyProfileSyncAction, previewProfileSyncAction, setProfileModelMediaAction } from "@/app/(dashboard)/catalog/actions";
import { Checkbox } from "@/components/ui/checkbox";
import { mediaThumbUrl } from "@/lib/profile-media/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SyncPreview } from "@/lib/brand-catalog/service";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";

export type ProfileModelInfo = { id: string; label: string; title: string };

/** Profil sayfasi: bagli katalog modelleri ve "Modellerden guncelle" (onizleme -> onay). Fiyatlar korunur; Etsy'ye gonderim ayri. */
export type ProfileModelMedia = { id: string; title: string; fileName: string; model: string; on: boolean };

export function ProfileModelsSync({ profileId, models }: { profileId: string; models: ProfileModelInfo[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<SyncPreview | null>(null);

  const describe = (c: string) => {
    if (c === "costs") return t("ctlg.sync.costs");
    const m = /^(closed|opened):(\d+)$/.exec(c);
    if (m) return t(m[1] === "closed" ? "ctlg.sync.closed" : "ctlg.sync.opened", { count: Number(m[2]) });
    const v = /^([+-])([^:]+): (.*)$/.exec(c);
    if (v) return t(v[1] === "+" ? "ctlg.sync.added" : "ctlg.sync.removed", { name: v[2], list: v[3] });
    return c;
  };

  return (
    <Card data-testid="profile-models">
      <CardHeader>
        <CardTitle>{t("ctlg.sync.title")}</CardTitle>
        <CardDescription>{t("ctlg.sync.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2">
        {models.map((m, i) => (
          <Link key={m.id} href={`/catalog?style=${encodeURIComponent(m.id)}`} className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-sm hover:bg-muted">
            {i === 0 && <Crown className="size-3.5 text-primary" aria-label={t("ctlg.multi.main")} />}
            {m.label && <span className="font-medium">{m.label}:</span>}
            {m.title}
          </Link>
        ))}
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await previewProfileSyncAction(profileId);
              if (!r.ok) return void toast.error(r.error);
              setPreview(r.data);
            })
          }
          data-testid="profile-sync"
        >
          {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} {t("ctlg.sync.run")}
        </Button>
      </CardContent>
      {preview && (
        <Dialog open onOpenChange={(o) => !o && setPreview(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("ctlg.sync.title")}</DialogTitle>
              <DialogDescription>{t("ctlg.sync.previewHint")}</DialogDescription>
            </DialogHeader>
            {preview.changes.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("ctlg.sync.none")}</p>
            ) : (
              <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="profile-sync-changes">
                {preview.changes.map((c) => (
                  <li key={c}>{describe(c)}</li>
                ))}
              </ul>
            )}
            {preview.report.errors.map((e) => (
              <p key={e} className="text-sm text-destructive">
                {t(`ctlg.multi.err.${e}` as TranslationKey)}
              </p>
            ))}
            <DialogFooter>
              <Button variant="outline" onClick={() => setPreview(null)}>
                {t("st.drive.cancel")}
              </Button>
              <Button
                busy={pending} disabled={pending || preview.changes.length === 0 || preview.report.errors.length > 0}
                onClick={() =>
                  start(async () => {
                    const r = await applyProfileSyncAction(profileId);
                    if (!r.ok) return void toast.error(r.error);
                    toast.success(t("ctlg.sync.done") + (r.data.linkedMockups ? " " + t("ctlg.sync.linked", { count: r.data.linkedMockups }) : ""));
                    setPreview(null);
                    router.refresh();
                  })
                }
                data-testid="profile-sync-apply"
              >
                {t("ctlg.sync.apply")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}

/** Profil > Medya > Sabit fotograflar: bagli katalog modellerinin gorselleri (chart'lar dahil); ilanda profil fotograflarindan sonra gelir. */
export function ProfileModelMediaList({ profileId, media }: { profileId: string; media: ProfileModelMedia[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2 border-t pt-4" data-testid="profile-model-media">
        <h3 className="text-sm font-semibold">{t("ctlg.sync.mediaTitle")}</h3>
        {media.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("ctlg.sync.mediaEmpty")}</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">{t("ctlg.sync.mediaHint")}</p>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
              {media.map((m) => (
                <li key={m.id} className={cn("overflow-hidden rounded-lg border bg-card", !m.on && "opacity-50")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaThumbUrl(m.id, 300)} alt={m.title} className="aspect-square w-full bg-muted object-contain" loading="lazy" />
                  <div className="space-y-1 p-1.5 text-xs">
                    <p className="truncate font-medium" title={m.fileName}>
                      {m.title}
                    </p>
                    <p className="truncate text-muted-foreground">{m.model}</p>
                    <label className="flex items-center gap-1.5">
                      <Checkbox
                        checked={m.on}
                        disabled={pending}
                        onCheckedChange={(v) =>
                          start(async () => {
                            const r = await setProfileModelMediaAction(profileId, m.id, v === true);
                            if (!r.ok) return void toast.error(r.error);
                            router.refresh();
                          })
                        }
                      />
                      {t("ctlg.media.include")}
                    </label>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
    </div>
  );
}
