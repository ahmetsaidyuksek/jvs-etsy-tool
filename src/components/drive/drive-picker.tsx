"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FolderOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDriveReadTokenAction } from "@/app/(dashboard)/drive-actions";
import { getPickerConfig, mapPickerResponse, PICKER_NOT_CONFIGURED_HINT, type PickedItem } from "@/lib/drive/picker";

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

// NEXT_PUBLIC_* değerleri derleme sırasında gömülür; erişim birebir bu biçimde olmalı.
const CONFIG = getPickerConfig({
  apiKey: process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY,
  projectNumber: process.env.NEXT_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER,
});

export const isPickerConfigured = CONFIG !== null;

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
    s.onerror = () => reject(new Error("Google betiği yüklenemedi."));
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
  const [busy, setBusy] = useState(false);

  async function open() {
    if (!CONFIG) return;
    setBusy(true);
    try {
      const [, tokenRes] = await Promise.all([loadPicker(), getDriveReadTokenAction()]);
      if (!tokenRes.ok) {
        toast.error(tokenRes.error);
        return;
      }
      const view = new google.picker.DocsView(google.picker.ViewId.DOCS).setIncludeFolders(true);
      if (mode === "folder") {
        view.setSelectFolderEnabled(true).setMimeTypes("application/vnd.google-apps.folder");
      } else {
        view.setSelectFolderEnabled(false);
        if (mimeTypes?.length) view.setMimeTypes(mimeTypes.join(","));
        if (parentFolderId) view.setParent(parentFolderId);
      }
      const builder = new google.picker.PickerBuilder()
        .setAppId(CONFIG.projectNumber)
        .setDeveloperKey(CONFIG.apiKey)
        .setOAuthToken(tokenRes.data.token)
        .setLocale("tr")
        .setTitle(title ?? (mode === "folder" ? "Klasör seçin" : "Dosya seçin"))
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
      toast.error(err instanceof Error ? err.message : "Google Picker açılamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      className={className}
      onClick={open}
      disabled={disabled || busy || !CONFIG}
      title={CONFIG ? undefined : PICKER_NOT_CONFIGURED_HINT}
    >
      {busy ? <Loader2 className="animate-spin" /> : <FolderOpen />}
      {label ?? (mode === "folder" ? "Klasör seç" : "Drive'dan seç")}
    </Button>
  );
}
