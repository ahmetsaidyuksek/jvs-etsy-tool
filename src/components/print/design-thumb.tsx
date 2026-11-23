"use client";

import { ImageOff } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** SKU tasarim dosyasinin Drive kucuk resmi (kimlik dogrulamali kendi rotamiz). Dosya yoksa/yuklenemezse bos kutu. */
export function DesignThumb({ fileId, size = 160, className, alt = "" }: { fileId: string | null; size?: number; className?: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40 text-muted-foreground print:border-foreground/30", className)}>
      {fileId && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Drive küçük resmi kimlik doğrulamalı kendi rotamızdan gelir
        <img src={`/api/drive/thumbnail/file/${fileId}?size=${size}`} alt={alt} loading="eager" onError={() => setFailed(true)} className="size-full object-contain" />
      ) : (
        <ImageOff className="size-4" aria-hidden />
      )}
    </div>
  );
}
