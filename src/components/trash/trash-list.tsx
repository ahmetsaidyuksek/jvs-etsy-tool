"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RotateCcw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { emptyTrashAction, purgeTrashEntryAction, restoreTrashAction } from "@/app/(dashboard)/silinenler/actions";
import { COUNT_LABELS, KIND_LABELS } from "@/lib/trash/model";
import { CONFIRM_WORD, isConfirmed } from "@/lib/trash/confirm";
import type { TrashItemDTO } from "@/lib/trash/service";

const dateFormatter = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });

function summary(item: TrashItemDTO): string {
  const parts = COUNT_LABELS.filter(([k]) => item.counts[k] > 0 && k !== "unlinkedListings" && k !== "importedRemoved")
    .map(([k, label]) => `${item.counts[k]} ${label}`);
  if (item.counts.importedRemoved > 0) parts.push(`${item.counts.importedRemoved} içe aktarılmış ilan`);
  return parts.join(" · ");
}

export function TrashList({ items }: { items: TrashItemDTO[] }) {
  const router = useRouter();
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
      toast.success(`Geri yüklendi: ${res.data.label}`);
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
      else toast.success("Kalıcı olarak silindi.");
      setPurge(null);
      router.refresh();
    });
  }

  function doEmpty() {
    startTransition(async () => {
      const res = await emptyTrashAction();
      if (!res.ok) toast.error(res.error);
      else toast.success(`${res.data.count} kayıt kalıcı olarak silindi.`);
      setEmptyOpen(false);
      setTyped("");
      router.refresh();
    });
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">Silinenler boş.</div>
    );
  }

  const emptyReq = { required: true, phrase: CONFIRM_WORD, reason: null };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground tabular-nums">{items.length} kayıt</span>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => setEmptyOpen(true)}>
          <Trash2 /> Çöpü boşalt
        </Button>
      </div>
      <ul className="divide-y rounded-xl border">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{KIND_LABELS[item.kind] ?? item.kind}</Badge>
                <span className="truncate font-medium" title={item.label}>
                  {item.label}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {summary(item) || "—"}
                {item.etsyDraftsDeleted > 0 ? ` · ${item.etsyDraftsDeleted} Etsy taslağı silindi` : ""}
                {item.driveItems > 0 ? ` · ${item.driveItems} Drive öğesi Drive çöpünde` : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                Silindi: {dateFormatter.format(new Date(item.deletedAt))} · <span className="tabular-nums">{item.daysLeft}</span> gün sonra kalıcı silinir
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" disabled={pending} onClick={() => restore(item)}>
                <RotateCcw /> Geri yükle
              </Button>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setPurge(item)}>
                <Trash2 /> Kalıcı sil
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={purge !== null} onOpenChange={(o) => !o && setPurge(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kalıcı olarak silinsin mi?</DialogTitle>
            <DialogDescription>
              &quot;{purge?.label}&quot; çöp kutusundan silinir ve artık geri yüklenemez. Drive&apos;daki dosyalar Drive çöpünde kalır (Google 30 gün sonra temizler).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>İptal</DialogClose>
            <Button variant="destructive" disabled={pending} onClick={doPurge}>
              <Trash2 /> Kalıcı sil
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
            <DialogTitle>Çöp kutusu boşaltılsın mı?</DialogTitle>
            <DialogDescription>
              {items.length} kayıt kalıcı olarak silinir ve geri yüklenemez. Drive çöpündeki dosyalara dokunulmaz.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="empty-confirm" className="block text-sm">
              Onaylamak için <span className="rounded bg-muted px-1 font-mono font-semibold">{CONFIRM_WORD}</span> yazın:
            </label>
            <Input id="empty-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>İptal</DialogClose>
            <Button variant="destructive" disabled={pending || !isConfirmed(emptyReq, typed)} onClick={doEmpty}>
              <Trash2 /> Çöpü boşalt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
