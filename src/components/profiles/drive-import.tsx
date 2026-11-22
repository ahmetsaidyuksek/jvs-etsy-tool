"use client";

import { useState } from "react";
import { toast } from "sonner";
import { importProfileMediaAction, type ImportOutcome } from "@/app/(dashboard)/profiles/media-actions";
import { DrivePicker, type PickedItem } from "@/components/drive/drive-picker";
import { classifyPicked } from "@/lib/profile-media/import-plan";
import { IMAGE_MIME_TYPES, VIDEO_MIME_TYPES, type ProfileMediaState } from "@/lib/profile-media/types";

function report(res: { ok: true; data: ImportOutcome } | { ok: false; error: string }, onChange: (s: ProfileMediaState) => void): boolean {
  if (!res.ok) {
    toast.error(res.error);
    return false;
  }
  onChange(res.data.state);
  const { added, errors, warnings } = res.data.result;
  if (added > 0) toast.success(`${added} dosya Drive'dan eklendi.`);
  for (const e of errors) toast.error(e);
  if (warnings.length > 0) toast.warning(warnings.join(" · "), { duration: 12000 });
  return true;
}

/** Sabit foto/video: Picker ile secilen dosyalar dogrudan kaydedilir ve profil klasorune tasinir. */
export function DriveImportMedia({
  profileId,
  folderId,
  disabled,
  onChange,
}: {
  profileId: string;
  folderId?: string | null;
  disabled: boolean;
  onChange: (s: ProfileMediaState) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function picked(items: PickedItem[]) {
    setBusy(true);
    try {
      const ok = items.filter((i) => classifyPicked(i.mimeType, i.sizeBytes).kind !== "rejected");
      if (ok.length < items.length) toast.error(`${items.length - ok.length} dosya desteklenmeyen türde; atlandı.`);
      if (ok.length === 0) return;
      report(await importProfileMediaAction({ profileId, moveIntoFolder: true, driveFileIds: ok.map((i) => i.id) }), onChange);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DrivePicker
      mode="files"
      label="Drive'dan ekle"
      title="Sabit fotoğraf / video seçin"
      mimeTypes={[...IMAGE_MIME_TYPES.filter((m) => m !== "image/webp"), ...VIDEO_MIME_TYPES]}
      parentFolderId={folderId ?? undefined}
      maxItems={20}
      disabled={disabled || busy}
      onPicked={(items) => void picked(items)}
    />
  );
}
