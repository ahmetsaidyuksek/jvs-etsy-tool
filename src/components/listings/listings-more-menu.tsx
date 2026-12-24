"use client";

import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { toast } from "sonner";
import {
  Download,
  FileSpreadsheet,
  MoreHorizontal,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { downloadListingsExport } from "@/components/bulk/export-client";
import { useT } from "@/lib/i18n/client";
import {
  buildListingsHref,
  type ListingsFilters,
} from "@/lib/listings/filters";
import { useListingSelection } from "@/lib/listings/selection-store";
import { confirmDiscardUnsaved } from "./unsaved-guard";

/**
 * Sayfa basligindaki "..." menusu: ikincil islemler. Etsy senkronu ust cubuktaki Senkron panelinde;
 * ice aktarma tablo gorunumunde acilir (satirlar tabloya kaydedilmemis eklenir).
 */
export function ListingsMoreMenu({ filters }: { filters: ListingsFilters }) {
  const t = useT();
  const router = useRouter();
  const [selected] = useListingSelection();
  const [exporting, setExporting] = useState(false);

  function openImport() {
    if (!confirmDiscardUnsaved(t)) return;
    // buildListingsHref tablo gorunumunde her zaman "?view=table" icerir
    router.push(`${buildListingsHref(filters, { view: "table" })}&import=1`);
  }

  async function exportExcel() {
    const ids = [...selected];
    setExporting(true);
    try {
      await downloadListingsExport(ids);
    } catch {
      toast.error(t("bulk.exportFailed"));
    } finally {
      setExporting(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            aria-label={t("listings.moreActions")}
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onClick={openImport}>
          <Upload /> {t("listings.menu.import")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => void exportExcel()}
          disabled={exporting}
        >
          <Download />{" "}
          {selected.size > 0
            ? t("listings.menu.exportSelected", { count: selected.size })
            : t("listings.menu.export")}
        </DropdownMenuItem>
        <DropdownMenuItem
          render={<a href="/templates/etsy-import-sablonu.xlsx" download />}
        >
          <FileSpreadsheet /> {t("listings.menu.template")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
