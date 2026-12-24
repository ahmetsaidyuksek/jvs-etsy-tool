"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useState } from "react";
import { toast } from "sonner";
import { FolderOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale, useT } from "@/lib/i18n/client";
import { getPickerSessionAction } from "@/app/(dashboard)/drive-actions";
import { mapPickerResponse, type PickedItem } from "@/lib/drive/picker";
import { DriveBrowser } from "./drive-browser";

export type { PickedItem } from "@/lib/drive/picker";

export type DrivePickerProps = {
  /** folder: tek klasör seçer. files: dosya(lar) seçer (klasörlerde gezinilebilir). */
  mode: "folder" | "files";
  onPicked: (items: PickedItem[]) => void;
  /** Yalnızca files modu: izin verilen MIME türleri, ör. ["image/png", "video/mp4"]. */
  mimeTypes?: string[];
  /** Yalnızca files modu: seçici bu klasörde açılır. */
  parentFolderId?: string;
  /** Yalnızca files modu: en fazla seçilecek dosya sayısı. */
  maxItems?: number;
  title?: string;
  label?: string;
  disabled?: boolean;
  variant?: "default" | "outline" | "secondary" | "ghost";
  className?: string;
};

// Picker API anahtarı istemci paketine gömülmez: yalnızca sunucu ortam değişkenidir ve
// oturum açmış kullanıcıya, seçici açılırken getPickerSessionAction ile verilir.

let loader: Promise<void> | null = null;

/** gapi betiğini bir kez yükler ve 'picker' modülünü hazırlar. */
function loadPicker(): Promise<void> {
  if (loader) return loader;
  loader = new Promise<void>((resolve, reject) => {
    const ready = () => gapi.load("picker", () => resolve());
    if (typeof window !== "undefined" && "gapi" in window) return ready();
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.async = true;
    s.onload = ready;
    s.onerror = () => reject(new Error("GOOGLE_SCRIPT_LOAD_FAILED"));
    document.head.appendChild(s);
  }).catch((err) => {
    loader = null; // sonraki denemede yeniden dene
    throw err;
  });
  return loader;
}

export function DrivePicker({
  mode,
  onPicked,
  mimeTypes,
  parentFolderId,
  maxItems,
  title,
  label,
  disabled,
  variant = "outline",
  className,
}: DrivePickerProps) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useBusyState(false);
  const [browsing, setBrowsing] = useState(false);

  /** Yedek: Google'in kendi secicisi (uygulamanin goremedigi dosyalar icin). */
  async function openGoogle() {
    setBrowsing(false);
    setBusy(true);
    try {
      const [, session] = await Promise.all([loadPicker(), getPickerSessionAction()]);
      if (!session.ok) {
        toast.error(session.error);
        return;
      }
      const { token, apiKey, projectNumber } = session.data;
      const view = new google.picker.DocsView(google.picker.ViewId.DOCS).setIncludeFolders(true);
      if (mode === "folder") {
        view.setSelectFolderEnabled(true).setMimeTypes("application/vnd.google-apps.folder");
      } else {
        view.setSelectFolderEnabled(false);
        if (mimeTypes?.length) view.setMimeTypes(mimeTypes.join(","));
        if (parentFolderId) view.setParent(parentFolderId);
      }
      const builder = new google.picker.PickerBuilder()
        .setAppId(projectNumber)
        .setDeveloperKey(apiKey)
        .setOAuthToken(token)
        .setLocale(locale)
        .setTitle(title ?? (mode === "folder" ? t("lf.picker.pickFolder") : t("lf.picker.pickFile")))
        .addView(view)
        .setCallback((data) => {
          const items = mapPickerResponse(data);
          if (items) onPicked(mode === "folder" ? items.slice(0, 1) : items);
          // iptal: sessizce kapanır
        });
      if (mode === "files") {
        builder.enableFeature(google.picker.Feature.MULTISELECT_ENABLED);
        if (maxItems && maxItems > 0) builder.setMaxItems(maxItems);
      }
      builder.build().setVisible(true);
    } catch (err) {
      toast.error(err instanceof Error && err.message !== "GOOGLE_SCRIPT_LOAD_FAILED" ? err.message : err instanceof Error ? t("lf.picker.scriptFailed") : t("lf.picker.openFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant={variant} className={className} onClick={() => setBrowsing(true)} disabled={disabled || busy}>
        {busy ? <Loader2 className="animate-spin" /> : <FolderOpen />}
        {label ?? (mode === "folder" ? t("lf.picker.folderLabel") : t("lf.picker.driveLabel"))}
      </Button>
      {browsing && (
        <DriveBrowser
          open
          onOpenChange={setBrowsing}
          mode={mode}
          mimeTypes={mimeTypes}
          startFolderId={parentFolderId}
          maxItems={maxItems}
          title={title ?? (mode === "folder" ? t("lf.picker.pickFolder") : t("lf.picker.pickFile"))}
          onPicked={(items) => onPicked(mode === "folder" ? items.slice(0, 1) : items)}
          onGoogle={() => void openGoogle()}
        />
      )}
    </>
  );
}
