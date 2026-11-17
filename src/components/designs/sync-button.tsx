"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { syncAllAction, syncNicheAction } from "@/app/(dashboard)/niches/actions";
import { Button } from "@/components/ui/button";
import type { DesignSyncCounts, SyncAllResult } from "@/lib/drive/sync";

export function describeDesigns(c: DesignSyncCounts): string {
  const parts = [`${c.total} tasarım`];
  if (c.created) parts.push(`${c.created} yeni`);
  if (c.updated) parts.push(`${c.updated} güncellendi`);
  if (c.removed) parts.push(`${c.removed} silindi`);
  if (c.missing) parts.push(`${c.missing} eksik`);
  return parts.join(", ");
}

export function describeSyncAll(r: SyncAllResult): string {
  const n = r.niches;
  const niche = [`${n.created} yeni niş`, `${n.updated} güncellenen`, `${n.deactivated} pasifleşen`].join(", ");
  return `${niche}. ${describeDesigns(r.designs)}.`;
}

/** Tüm Drive'ı (nicheId yok) veya tek bir nişi senkronize eder. */
export function SyncButton({
  nicheId,
  label,
  variant = "outline",
  size,
  disabled,
}: {
  nicheId?: string;
  label: string;
  variant?: "default" | "outline" | "ghost";
  size?: "sm" | "default";
  disabled?: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      if (nicheId) {
        const res = await syncNicheAction(nicheId);
        if (res.ok && res.data) toast.success(`Senkronize edildi: ${describeDesigns(res.data)}`);
        else if (!res.ok) toast.error(res.error);
      } else {
        const res = await syncAllAction();
        if (res.ok && res.data) {
          if (res.data.errors.length > 0) {
            toast.warning(`${describeSyncAll(res.data)} Hatalı: ${res.data.errors.map((e) => `${e.nicheName} (${e.message})`).join("; ")}`);
          } else toast.success(describeSyncAll(res.data));
        } else if (!res.ok) toast.error(res.error);
      }
    });
  }

  return (
    <Button variant={variant} size={size} onClick={run} disabled={pending || disabled}>
      <RefreshCw className={pending ? "animate-spin" : undefined} /> {pending ? "Senkronize ediliyor..." : label}
    </Button>
  );
}
