"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useEffect, useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteToTrashAction, previewDeleteAction } from "@/app/(dashboard)/trash/actions";
import { isConfirmed } from "@/lib/trash/confirm";
import { useT } from "@/lib/i18n/client";
import { COUNT_LABELS, type TrashKind } from "@/lib/trash/model";
import { ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";
import type { DeletePreview } from "@/lib/trash/service";

export type DeleteTarget = { kind: TrashKind; ids: string[]; title: string };
export type DeleteDone = { becameSku: boolean; labels: string[] };

type Props = {
  target: DeleteTarget | null;
  onClose: () => void;
  /** Silme tamamlaninca (cop kutusuna tasindi) */
  onDeleted?: (done: DeleteDone) => void;
};

/** Ortak silme penceresi: sunucudan onizleme alir, sayilari/etkilenen ilanlari gosterir, gerekirse onay metni ister. */
export function DeleteDialog({ target, onClose, onDeleted }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        {target && <DeleteBody key={`${target.kind}:${target.ids.join(",")}`} target={target} onClose={onClose} onDeleted={onDeleted} />}
      </DialogContent>
    </Dialog>
  );
}

type PreviewState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; preview: DeletePreview };

function DeleteBody({ target, onClose, onDeleted }: { target: DeleteTarget; onClose: () => void; onDeleted?: (d: DeleteDone) => void }) {
  const router = useRouter();
  const t = useT();
  const [state, setState] = useState<PreviewState>({ status: "loading" });
  const [alsoEtsy, setAlsoEtsy] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useBusyState(false);

  useEffect(() => {
    let live = true;
    void previewDeleteAction({ kind: target.kind, ids: target.ids }).then((res) => {
      if (!live) return;
      setState(res.ok ? { status: "ready", preview: res.data } : { status: "error", message: res.error });
    });
    return () => {
      live = false;
    };
  }, [target.kind, target.ids]);

  const preview = state.status === "ready" ? state.preview : null;
  const confirmed = preview ? isConfirmed(preview.confirm, typed) : false;

  async function run() {
    if (!preview) return;
    setBusy(true);
    try {
      const res = await deleteToTrashAction({
        request: { kind: target.kind, ids: target.ids },
        deleteEtsyDrafts: alsoEtsy && preview.etsyLinked > 0,
        confirmText: typed,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const o = res.data;
      toast.success(t("trashUi.del.movedToast", { label: o.label }));
      if (o.etsyDeleted > 0) toast.success(t("trashUi.del.etsyDeletedToast", { count: o.etsyDeleted }));
      if (o.skipped.length > 0) {
        toast.warning(t("trashUi.del.skippedToast", { count: o.skipped.length, list: o.skipped.map((s) => `"${s.title}" (${s.reason})`).join(" · ") }), { duration: 15000 });
      }
      if (o.warnings.length > 0) toast.warning(o.warnings.slice(0, 4).join(" · "), { duration: 12000 });
      onClose();
      onDeleted?.({ becameSku: o.becameSku, labels: [o.label] });
      router.refresh();
    } catch {
      toast.error(t("trashUi.del.failedToast"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{target.title}</DialogTitle>
        <DialogDescription>
          {t("trashUi.del.description")}
        </DialogDescription>
      </DialogHeader>

      {state.status === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t("trashUi.del.loading")}
        </p>
      )}
      {state.status === "error" && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {state.message}
        </p>
      )}

      {preview && (
        <div className="space-y-3 text-sm">
          <ul className="space-y-0.5 rounded-md border bg-muted/30 p-3">
            {preview.items.slice(0, 6).map((i) => (
              <li key={i.id} className="truncate font-medium">
                {i.label}
              </li>
            ))}
            {preview.items.length > 6 && <li className="text-muted-foreground">{t("trashUi.del.moreItems", { count: preview.items.length - 6 })}</li>}
          </ul>

          <ul className="list-disc space-y-0.5 pl-5">
            {COUNT_LABELS.filter(([k]) => preview.counts[k] > 0).map(([k]) => (
              <li key={k}>
                <span className="font-medium tabular-nums">{preview.counts[k]}</span> {t(`trashUi.count.${k}`)}
              </li>
            ))}
            {preview.etsyLinked > 0 && (
              <li>
                <span className="font-medium tabular-nums">{preview.etsyLinked}</span> {t("trashUi.del.etsyLinked")}
              </li>
            )}
            {preview.driveItems > 0 && (
              <li>
                <span className="font-medium tabular-nums">{preview.driveItems}</span> {t("trashUi.del.driveItems")}
              </li>
            )}
          </ul>

          {preview.listings.length > 0 && (
            <div className="space-y-1">
              <p className="font-medium">
                {preview.listingsAction === "modify" ? t("trashUi.del.listingsModify") : t("trashUi.del.listingsDelete")}
              </p>
              <ul className="max-h-36 space-y-0.5 overflow-y-auto rounded-md border p-2 text-xs">
                {preview.listings.map((l) => (
                  <li key={l.id} className="truncate">
                    {l.title}
                    {l.sku ? <span className="text-muted-foreground"> · {l.sku}</span> : null}
                    {l.onEtsy ? <span className="text-muted-foreground"> · {t("trashUi.del.onEtsy")}</span> : null}
                  </li>
                ))}
                {preview.listingsHidden > 0 && <li className="text-muted-foreground">{t("trashUi.del.moreListings", { count: preview.listingsHidden })}</li>}
              </ul>
            </div>
          )}

          {preview.warnings.map((w) => (
            <p key={w} className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
              {w}
            </p>
          ))}

          {preview.etsyLinked > 0 && (
            <label className="flex items-start gap-2 rounded-md border p-3">
              <Checkbox checked={alsoEtsy} onCheckedChange={(c) => setAlsoEtsy(c === true)} disabled={!ETSY_WRITES_ENABLED || busy} className="mt-0.5" />
              <span>
                {t("trashUi.del.alsoEtsy")}
                <span className="block text-xs text-muted-foreground">
                  {t("trashUi.del.alsoEtsyHintBefore")} <b>{t("trashUi.del.alsoEtsyHintBold")}</b> {t("trashUi.del.alsoEtsyHintAfter")}
                  {!ETSY_WRITES_ENABLED ? t("trashUi.del.etsyWritesOff") : ""}
                </span>
              </span>
            </label>
          )}

          {preview.confirm.required && preview.confirm.phrase && (
            <div className="space-y-1.5">
              <label htmlFor="trash-confirm" className="block text-sm">
                {t("trashUi.del.confirmBefore", { reason: preview.confirm.reason ?? "" })}{" "}
                <span className="rounded bg-muted px-1 font-mono font-semibold">{preview.confirm.phrase}</span> {t("trashUi.del.confirmAfter")}
              </label>
              <Input id="trash-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" disabled={busy} />
            </div>
          )}
        </div>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={busy} />}>{t("trashUi.del.cancel")}</DialogClose>
        <Button variant="destructive" onClick={() => void run()} disabled={!preview || !confirmed || busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Trash2 />} {busy ? t("trashUi.del.moving") : t("trashUi.del.moveToTrash")}
        </Button>
      </DialogFooter>
    </>
  );
}
