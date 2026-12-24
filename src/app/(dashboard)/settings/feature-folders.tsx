"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useState } from "react";
import { toast } from "sonner";
import { ExternalLink, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DrivePicker, type PickedItem } from "@/components/drive/drive-picker";
import { FEATURE_FOLDER_KINDS, type FeatureFolderKind, type FeatureFolderSetting } from "@/lib/drive/feature-folders-core";
import { useT } from "@/lib/i18n/client";
import { clearFeatureFolderAction, setFeatureFolderAction } from "./actions";

export type FeatureFolderRow = { kind: FeatureFolderKind; custom: FeatureFolderSetting | null; defaultName: string; /** <kok>/<ana tur>/<ad> */ perCategory?: boolean };

const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;

/** Ozellik basina Drive klasoru: Profiller, Mockup sablonlari, Yedekler. Secilmezse ana klasorun altindaki varsayilan alt klasor. */
export function FeatureFolders({ rows, rootName, pickerConfigured }: { rows: FeatureFolderRow[]; rootName: string | null; pickerConfigured: boolean }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [pick, setPick] = useState<{ kind: FeatureFolderKind; item: PickedItem } | null>(null);
  const [move, setMove] = useState(true);

  function apply() {
    if (!pick) return;
    const { kind, item } = pick;
    startTransition(async () => {
      const res = await setFeatureFolderAction(kind, item.id, { move: move && kind !== "backups" });
      setPick(null);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("droots.set", { name: res.data!.name, moved: res.data!.moved }));
      if (res.data!.failed > 0) toast.warning(t("droots.failed", { count: res.data!.failed }));
    });
  }

  function reset(kind: FeatureFolderKind) {
    startTransition(async () => {
      const res = await clearFeatureFolderAction(kind);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("droots.reset"));
    });
  }

  const ordered = FEATURE_FOLDER_KINDS.map((k) => rows.find((r) => r.kind === k)).filter((r): r is FeatureFolderRow => !!r);

  return (
    <div className="space-y-2 rounded-lg border p-3" data-testid="feature-folders">
      <div>
        <p className="text-sm font-medium">{t("droots.title")}</p>
        <p className="text-xs text-muted-foreground">{t("droots.intro")}</p>
      </div>
      <ul className="divide-y text-sm">
        <li className="flex flex-wrap items-center gap-2 py-2">
          <span className="w-40 shrink-0 text-muted-foreground">{t("droots.kinds.designs")}</span>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{t("droots.default", { root: rootName ?? "—", name: `${t("droots.categoryPh")} / Designs / ${t("droots.sectionPh")}` })}</span>
        </li>
        {ordered.map((r) => (
          <li key={r.kind} className="flex flex-wrap items-center gap-2 py-2" data-testid={`feature-folder-${r.kind}`}>
            <span className="w-40 shrink-0 text-muted-foreground">{t(`droots.kinds.${r.kind}`)}</span>
            <span className="min-w-0 flex-1 truncate">
              {r.custom ? (
                <a href={folderUrl(r.custom.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
                  {r.custom.name} <ExternalLink className="size-3.5" />
                </a>
              ) : (
                <span className="text-muted-foreground">{t("droots.default", { root: rootName ?? "—", name: r.perCategory ? `${t("droots.categoryPh")} / ${r.defaultName}` : r.defaultName })}</span>
              )}
            </span>
            <DrivePicker
              mode="folder"
              title={t("droots.pickTitle", { kind: t(`droots.kinds.${r.kind}`) })}
              label={t("droots.pick")}
              disabled={pending || !pickerConfigured}
              onPicked={(items) => items[0] && (setMove(true), setPick({ kind: r.kind, item: items[0] }))}
            />
            {r.custom && (
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => reset(r.kind)}>
                <RotateCcw /> {t("droots.useDefault")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Dialog open={pick !== null} onOpenChange={(o) => !o && !pending && setPick(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("droots.dialogTitle")}</DialogTitle>
            <DialogDescription>{pick ? t("droots.dialogBody", { kind: t(`droots.kinds.${pick.kind}`), name: pick.item.name ?? pick.item.id }) : ""}</DialogDescription>
          </DialogHeader>
          {pick && pick.kind !== "backups" && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={move} onCheckedChange={(v) => setMove(v === true)} className="mt-0.5" />
              <span>
                {t("droots.moveLabel")}
                <span className="block text-xs text-muted-foreground">{t("droots.moveHint")}</span>
              </span>
            </label>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPick(null)} disabled={pending}>
              {t("st.drive.cancel")}
            </Button>
            <Button onClick={apply} busy={pending} disabled={pending}>
              {t("st.drive.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
