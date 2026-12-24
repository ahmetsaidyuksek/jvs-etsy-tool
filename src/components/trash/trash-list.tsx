"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { toast } from "sonner";
import { RotateCcw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { emptyTrashAction, purgeTrashEntryAction, restoreTrashAction } from "@/app/(dashboard)/trash/actions";
import { COUNT_LABELS } from "@/lib/trash/model";
import { CONFIRM_WORD, isConfirmed } from "@/lib/trash/confirm";
import type { TrashItemDTO } from "@/lib/trash/service";
import { useLocale, useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";

import { INTL_TAGS } from "@/lib/i18n/config";

function summary(item: TrashItemDTO, t: TFunction): string {
  const parts = COUNT_LABELS.filter(([k]) => item.counts[k] > 0 && k !== "unlinkedListings" && k !== "importedRemoved")
    .map(([k]) => `${item.counts[k]} ${t(`trashUi.count.${k}`)}`);
  if (item.counts.importedRemoved > 0) parts.push(t("trashUi.list.importedListings", { count: item.counts.importedRemoved }));
  return parts.join(" · ");
}

export function TrashList({ items, readOnly }: { items: (TrashItemDTO & {scopeLabel:string})[]; readOnly:boolean }) {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const dateFormatter = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });
  const [pending, startTransition] = useTransition();
  const [purge, setPurge] = useState<TrashItemDTO | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const [typed, setTyped] = useState("");

  function restore(item: TrashItemDTO) {
    startTransition(async () => {
      const res = await restoreTrashAction(item.id);
      if (!res.ok) {
        toast.error(res.error, { duration: 12000 });
        return;
      }
      toast.success(t("trashUi.list.restoredToast", { label: res.data.label }));
      if (res.warnings && res.warnings.length > 0) toast.warning(res.warnings.slice(0, 4).join(" · "), { duration: 15000 });
      router.refresh();
    });
  }

  function doPurge() {
    if (!purge) return;
    const target = purge;
    startTransition(async () => {
      const res = await purgeTrashEntryAction(target.id);
      if (!res.ok) toast.error(res.error);
      else toast.success(t("trashUi.list.purgedToast"));
      setPurge(null);
      router.refresh();
    });
  }

  function doEmpty() {
    startTransition(async () => {
      const res = await emptyTrashAction();
      if (!res.ok) toast.error(res.error);
      else toast.success(t("trashUi.list.emptiedToast", { count: res.data.count }));
      setEmptyOpen(false);
      setTyped("");
      router.refresh();
    });
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">{t("trashUi.list.empty")}</div>
    );
  }

  const emptyReq = { required: true, phrase: CONFIRM_WORD, reason: null };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground tabular-nums">{t("trashUi.list.recordCount", { count: items.length })}</span>
        <Button variant="outline" size="sm" disabled={pending||readOnly} onClick={() => setEmptyOpen(true)}>
          <Trash2 /> {t("trashUi.list.emptyTrash")}
        </Button>
      </div>
      {readOnly&&<p className="text-sm text-muted-foreground">{t("shops.choose")}</p>}
      <ul className="divide-y rounded-xl border">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{t(`trashUi.kind.${item.kind}`)}</Badge>
                <span className="truncate font-medium" title={item.label}>
                  {item.label} · {item.scopeLabel}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {summary(item, t) || "—"}
                {item.etsyDraftsDeleted > 0 ? ` · ${t("trashUi.list.etsyDraftsDeleted", { count: item.etsyDraftsDeleted })}` : ""}
                {item.driveItems > 0 ? ` · ${t("trashUi.list.driveInTrash", { count: item.driveItems })}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("trashUi.list.deletedAt", { date: dateFormatter.format(new Date(item.deletedAt)) })}<span className="tabular-nums">{item.daysLeft}</span>{t("trashUi.list.daysLeft")}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" busy={pending} disabled={pending||readOnly} onClick={() => restore(item)}>
                <RotateCcw /> {t("trashUi.list.restore")}
              </Button>
              <Button size="sm" variant="outline" disabled={pending||readOnly} onClick={() => setPurge(item)}>
                <Trash2 /> {t("trashUi.list.purge")}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={purge !== null} onOpenChange={(o) => !o && setPurge(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("trashUi.list.purgeTitle")}</DialogTitle>
            <DialogDescription>
              {t("trashUi.list.purgeDescription", { label: purge?.label ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("trashUi.list.cancel")}</DialogClose>
            <Button variant="destructive" disabled={pending} onClick={doPurge}>
              <Trash2 /> {t("trashUi.list.purge")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={emptyOpen}
        onOpenChange={(o) => {
          setEmptyOpen(o);
          if (!o) setTyped("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("trashUi.list.emptyTitle")}</DialogTitle>
            <DialogDescription>
              {t("trashUi.list.emptyDescription", { count: items.length })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="empty-confirm" className="block text-sm">
              {t("trashUi.list.confirmBefore")} <span className="rounded bg-muted px-1 font-mono font-semibold">{CONFIRM_WORD}</span> {t("trashUi.list.confirmAfter")}
            </label>
            <Input id="empty-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("trashUi.list.cancel")}</DialogClose>
            <Button variant="destructive" disabled={pending || !isConfirmed(emptyReq, typed)} onClick={doEmpty}>
              <Trash2 /> {t("trashUi.list.emptyTrash")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
