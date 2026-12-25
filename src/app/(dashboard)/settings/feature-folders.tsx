"use client";

import { useState, useTransition } from "react";
import { ExternalLink, FolderOpen, Library, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { prepareDriveFolderAction } from "./actions";

function FolderLink({ area, shopId }: { area: "shop" | "shared"; shopId: string | null }) {
  const t = useT();
  const [id, setId] = useState("");
  const [pending, start] = useTransition();
  if (id) return <a className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
    href={"https://drive.google.com/drive/folders/" + encodeURIComponent(id)} target="_blank" rel="noopener noreferrer">
    {t("st.drive.openInDrive")} <ExternalLink className="size-4" />
  </a>;
  return <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
    const result = await prepareDriveFolderAction(area, shopId);
    if (result.ok) setId(result.data!);
    else toast.error(result.error);
  })}><FolderOpen />{t("droots.prepare")}</Button>;
}

export function DriveFolders({ connected, shopId, shopName }: {
  connected: boolean; shopId: string | null; shopName: string | null;
}) {
  const t = useT();
  return <section className="space-y-3 rounded-xl border bg-card p-5">
    <h2 className="font-semibold">{t("droots.title")}</h2>
    <div className="grid gap-3 md:grid-cols-2">
      <div className="flex min-w-0 flex-col items-start gap-3 rounded-lg border p-4">
        <h3 className="flex max-w-full items-center gap-2 font-medium"><Store className="size-4 shrink-0 text-primary" />
          <span className="truncate">Shops{shopName && " / " + shopName}</span>
        </h3>
        <p className="flex-1 text-sm text-muted-foreground">{t(shopId ? "droots.shop" : "droots.select")}</p>
        {shopId && <code className="break-all text-xs">Shops / {shopId}</code>}
        {connected && shopId && <FolderLink area="shop" shopId={shopId} />}
      </div>
      <div className="flex flex-col items-start gap-3 rounded-lg border p-4">
        <h3 className="flex items-center gap-2 font-medium"><Library className="size-4 text-primary" />Shared Library</h3>
        <p className="flex-1 text-sm text-muted-foreground">{t("droots.shared")}</p>
        <code className="text-xs">Shared Library</code>
        {connected && <FolderLink area="shared" shopId={null} />}
      </div>
    </div>
    <p className="text-xs text-muted-foreground">{t("droots.note")}</p>
  </section>;
}
