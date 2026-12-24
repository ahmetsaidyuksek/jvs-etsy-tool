"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { ChevronDown, Copy, Languages, Loader2, PencilRuler, Search, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteDialog } from "@/components/trash/delete-dialog";
import {
  getBulkLibraryTagsAction,
  loadBulkOptionsAction,
  loadBulkRowsAction,
  saveBulkRowsAction,
  setBulkAdsAction,
  type BulkOptionsResult,
  type LoadedBulkRow,
} from "@/app/(dashboard)/bulk/actions";
import { applyPatchToRows, libraryTagsPatch, skippedSummary } from "@/components/bulk/apply-patch";
import { BulkEditDialog, type BulkEditKind, type PatchFn } from "@/components/bulk/bulk-edit-dialog";
import { PushDialog, type PushTarget } from "@/components/bulk/push-dialog";
import { gridRowFromSaved, valuesOf, type GridRow } from "@/components/bulk/types";
import { regenerateTranslationsBulkAction } from "@/app/(dashboard)/listings/translation-actions";
import { PlanDialog } from "./plan-dialog";
import { ListingCopyDialog } from "./listing-copy-dialog";
import { validateRows } from "@/lib/bulk/columns";
import {
  ETSY_BULK_PUSH_DISABLED_MESSAGE,
  ETSY_BULK_PUSH_ENABLED,
  ETSY_WRITES_DISABLED_MESSAGE,
  ETSY_WRITES_ENABLED,
} from "@/lib/etsy/write-guard";
import { useT } from "@/lib/i18n/client";
import { clearSelection, useListingSelection } from "@/lib/listings/selection-store";

const SAVE_CHUNK = 25;
const EMPTY_OPTIONS: BulkOptionsResult = { shipping: [], returns: [], taxonomy: [], error: null };

function toGridRows(rows: LoadedBulkRow[]): GridRow[] {
  return rows.map((r) => gridRowFromSaved(r.id, r.values, r.sync, r.syncError, r.locks, r.profileId, r.origin));
}

/**
 * Liste gorunumunde secili ilanlar icin toplu islem cubugu: Etsy'ye gonder, Toplu Degisiklik (hemen kaydedilir),
 * kopyala, sil. Tablo gorunumunun kendi arac cubugu ayni secimi kullanir.
 */
export function ListingsSelectionBar() {
  const t = useT();
  const router = useRouter();
  const [selected] = useListingSelection();
  const [busy, setBusy] = useBusyState(false);
  const [editKind, setEditKind] = useState<BulkEditKind | null>(null);
  const [options, setOptions] = useState<BulkOptionsResult>(EMPTY_OPTIONS);
  const [pushTargets, setPushTargets] = useState<PushTarget[] | null>(null);
  const [planTargets, setPlanTargets] = useState<{ id: string; label: string }[] | null>(null);
  const [deleteIds, setDeleteIds] = useState<string[] | null>(null);
  const [copyTarget, setCopyTarget] = useState<{ id: string; title: string } | null>(null);

  const ids = [...selected];
  if (ids.length === 0) return null;

  async function loadRows(): Promise<LoadedBulkRow[] | null> {
    const res = await loadBulkRowsAction(ids);
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    return res.rows;
  }

  async function withBusy<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    try {
      return await fn();
    } catch {
      toast.error(t("listings.bar.failed"));
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function openPush() {
    await withBusy(async () => {
      const rows = await loadRows();
      if (!rows) return;
      const targets = rows
        .filter((r) => r.origin !== "imported")
        .map((r) => ({ id: r.id, sku: r.values.sku, title: r.values.title, state: r.values.state.trim().toLowerCase() || "draft" }));
      if (targets.length === 0) {
        toast.info(t("listings.bar.noEditable"));
        return;
      }
      setPushTargets(targets);
    });
  }

  async function openPlan() {
    await withBusy(async () => {
      const rows = await loadRows();
      if (!rows) return;
      const targets = rows.filter((r) => r.origin !== "imported").map((r) => ({ id: r.id, label: r.values.sku || r.values.title || t("bulk.unnamed") }));
      if (targets.length === 0) {
        toast.info(t("listings.bar.noEditable"));
        return;
      }
      setPlanTargets(targets);
    });
  }

  async function openEdit(kind: BulkEditKind) {
    if (kind === "category" || kind === "shipping" || kind === "return") {
      await withBusy(async () => {
        setOptions(await loadBulkOptionsAction());
        setEditKind(kind);
      });
      return;
    }
    setEditKind(kind);
  }

  /** Degisikligi uygular ve hemen kaydeder (liste gorunumunde tablo yok). */
  async function applyAndSave(patch: PatchFn) {
    await withBusy(async () => {
      const rows = await loadRows();
      if (!rows) return;
      const grid = toGridRows(rows);
      const outcome = applyPatchToRows(grid, new Set(ids), patch, t);
      const changedRows = outcome.rows.filter((r) => r._status === "modified");
      let saved = 0;
      let failed = 0;
      let invalid = 0;
      if (changedRows.length > 0) {
        const errs = validateRows(changedRows, t);
        const valid = changedRows.filter((_, i) => Object.keys(errs[i]).length === 0);
        invalid = changedRows.length - valid.length;
        for (let i = 0; i < valid.length; i += SAVE_CHUNK) {
          const chunk = valid.slice(i, i + SAVE_CHUNK);
          const res = await saveBulkRowsAction(chunk.map((r) => ({ clientKey: r._key, id: r._id, row: valuesOf(r) })));
          if (!res.ok) {
            failed += chunk.length;
            continue;
          }
          for (const x of res.results) {
            if (x.ok) saved++;
            else failed++;
          }
        }
      }
      const problems = outcome.skipped.length + failed + invalid;
      if (problems === 0) toast.success(t("listings.bar.updated", { count: saved }));
      else {
        toast.warning(t("listings.bar.updatedWithProblems", { saved, problems }), {
          description: [outcome.skipped.length > 0 ? skippedSummary(outcome.skipped) : "", failed + invalid > 0 ? t("listings.bar.saveFailures", { count: failed + invalid }) : ""]
            .filter(Boolean)
            .join(" | "),
          duration: 10000,
        });
      }
      router.refresh();
    });
  }

  async function applyLibraryTags() {
    await withBusy(async () => {
      const rows = await loadRows();
      if (!rows) return;
      const savedIds = rows.filter((r) => r.origin !== "imported").map((r) => r.id);
      if (savedIds.length === 0) {
        toast.info(t("listings.bar.noEditable"));
        return;
      }
      const res = await getBulkLibraryTagsAction(savedIds);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await applyAndSave(libraryTagsPatch(res.tags, t));
    });
  }

  async function setAds(enabled: boolean) {
    await withBusy(async () => {
      const res = await setBulkAdsAction(ids, enabled);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(t(enabled ? "listings.bar.adsOn" : "listings.bar.adsOff", { count: res.updated }));
      router.refresh();
    });
  }

  async function generateTranslations() {
    await withBusy(async () => {
      const res = await regenerateTranslationsBulkAction(ids);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.generated === 0) toast.info(t("trans.bulk.none"));
      else toast.success(t("trans.bulk.done", { count: res.generated, skipped: res.skipped }));
      router.refresh();
    });
  }

  async function openCopy() {
    await withBusy(async () => {
      const rows = await loadRows();
      const row = rows?.[0];
      if (!row) return;
      setCopyTarget({ id: row.id, title: row.values.title });
    });
  }

  const pushBlocked = !ETSY_WRITES_ENABLED || !ETSY_BULK_PUSH_ENABLED;
  const pushTitle = !ETSY_WRITES_ENABLED
    ? ETSY_WRITES_DISABLED_MESSAGE
    : !ETSY_BULK_PUSH_ENABLED
      ? ETSY_BULK_PUSH_DISABLED_MESSAGE
      : t("listings.bar.pushTitle");

  return (
    <>
      <div
        role="toolbar"
        aria-label={t("listings.bar.label")}
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm"
      >
        <span className="tabular-nums font-medium">{t("listings.bar.selected", { count: ids.length })}</span>
        <Button size="sm" onClick={() => void openPush()} busy={busy} disabled={busy || pushBlocked} title={pushTitle}>
          {busy ? <Loader2 className="animate-spin" /> : <Send />} {t("listings.bar.push")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void openPlan()} disabled={busy} title={t("listings.bar.planTitle")}>
          <Search /> {t("listings.bar.plan")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="sm" variant="outline" disabled={busy} />}>
            <PencilRuler /> {t("bulk.bulkEdit")} <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("bulk.rowsSelected", { count: ids.length })}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuItem onClick={() => void openEdit("price")}>{t("bulk.menu.price")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void openEdit("quantity")}>{t("bulk.menu.quantity")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void openEdit("tags")}>{t("bulk.menu.tags")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void applyLibraryTags()}>{t("bulk.menu.libraryTags")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void openEdit("category")}>{t("bulk.menu.category")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void openEdit("state")}>{t("bulk.menu.state")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void openEdit("who_made")}>{t("bulk.menu.whoMade")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void openEdit("when_made")}>{t("bulk.menu.whenMade")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void openEdit("shipping")}>{t("bulk.menu.shipping")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void openEdit("return")}>{t("bulk.menu.return")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void setAds(true)}>{t("bulk.menu.adsOn")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void setAds(false)}>{t("bulk.menu.adsOff")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" variant="outline" onClick={() => void generateTranslations()} disabled={busy} title={t("trans.bulk.title")}>
          <Languages /> {t("trans.bulk.action")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void openCopy()}
          disabled={busy || ids.length !== 1}
          title={ids.length === 1 ? undefined : t("listings.bar.copyOne")}
        >
          <Copy /> {t("listings.bar.copy")}
        </Button>
        <Button size="sm" variant="destructive" onClick={() => setDeleteIds(ids)} disabled={busy}>
          <Trash2 /> {t("listings.bar.delete")}
        </Button>
        <Button size="sm" variant="ghost" onClick={clearSelection}>
          <X /> {t("listings.bar.clear")}
        </Button>
      </div>

      <BulkEditDialog
        kind={editKind}
        count={ids.length}
        shipping={options.shipping}
        returns={options.returns}
        taxonomy={options.taxonomy}
        immediate
        onClose={() => setEditKind(null)}
        onApply={(patch) => void applyAndSave(patch)}
      />

      <PushDialog
        open={pushTargets !== null}
        onOpenChange={(o) => {
          if (!o) {
            setPushTargets(null);
            router.refresh();
          }
        }}
        targets={pushTargets ?? []}
        unsavedCount={0}
        saving={false}
        onSaveFirst={() => undefined}
        onResult={() => undefined}
      />

      <PlanDialog open={planTargets !== null} onOpenChange={(o) => !o && setPlanTargets(null)} targets={planTargets ?? []} />

      <DeleteDialog
        target={deleteIds ? { kind: "listing", ids: deleteIds, title: t("listings.bar.deleteTitle", { count: deleteIds.length }) } : null}
        onClose={() => setDeleteIds(null)}
        onDeleted={() => clearSelection()}
      />

      {copyTarget && (
        <ListingCopyDialog listingId={copyTarget.id} title={copyTarget.title} open onClose={() => setCopyTarget(null)} />
      )}
    </>
  );
}
