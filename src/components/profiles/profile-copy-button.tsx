"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileCopyDialog } from "./profile-copy-dialog";

/** Profil sayfası başlığındaki "Profili kopyala" düğmesi; kopyalanınca yeni profilin sayfasına gider. */
export function ProfileCopyButton({ profileId, profileName }: { profileId: string; profileName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Copy /> Profili kopyala
      </Button>
      <ProfileCopyDialog profileId={profileId} profileName={profileName} open={open} onClose={() => setOpen(false)} openAfterCopy />
    </>
  );
}
