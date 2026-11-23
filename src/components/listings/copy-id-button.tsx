"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

export function CopyIdButton({ value }: { value: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* pano erisimi yok */
    }
  }
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={t("lf.ads.copyId")} onClick={copy}>
      {done ? <Check /> : <Copy />}
    </Button>
  );
}
