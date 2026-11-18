"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PrintArea } from "@/lib/mockups/geometry";
import { composeToCanvas, type DrawableImage } from "@/lib/mockups/render";

const PREVIEW_LONG_SIDE = 700;
const THROTTLE_MS = 70;

type Ink = "light" | "dark";

/** Yerlesik ornek tasarim: seffaf zeminde buyuk "SAMPLE" yazisi + sekil. */
function makeSampleDesign(ink: Ink): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 600;
  c.height = 700;
  const ctx = c.getContext("2d");
  if (ctx) {
    const color = ink === "light" ? "#f8fafc" : "#111827";
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(300, 230, 170, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(300, 110);
    ctx.lineTo(400, 290);
    ctx.lineTo(200, 290);
    ctx.closePath();
    ctx.fill();
    ctx.font = "900 150px system-ui, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("SAMPLE", 300, 560);
    ctx.font = "600 44px system-ui, Arial, sans-serif";
    ctx.fillText("ÖRNEK TASARIM", 300, 640);
  }
  return c;
}

/**
 * Gercekci canli onizleme: bos mockup + tum kutulara ornek (veya yerel dosyadan secilen) tasarim, nihai mockup ile
 * AYNI cizici (composeToCanvas) kullanilarak ~700 px'te cizilir. Surukleme sirasinda da guncellenir (kisitlamali).
 * Secilen dosya yalnizca tarayicida okunur (createImageBitmap), hicbir yere yuklenmez.
 */
export function MockupLivePreview({
  imageUrl,
  aspect,
  areas,
  onNatural,
}: {
  imageUrl: string;
  aspect: number;
  areas: PrintArea[];
  onNatural: (w: number, h: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [blank, setBlank] = useState<HTMLImageElement | null>(null);
  const [ink, setInk] = useState<Ink>("dark");
  const [custom, setCustom] = useState<ImageBitmap | null>(null);
  const [customName, setCustomName] = useState("");
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const onNaturalRef = useRef(onNatural);

  useEffect(() => {
    onNaturalRef.current = onNatural;
  });

  // Bos mockup (ayni origin; tuval kirlenmez).
  useEffect(() => {
    let cancelled = false;
    const el = new Image();
    el.onload = () => {
      if (cancelled) return;
      setBlank(el);
      setError("");
      onNaturalRef.current(el.naturalWidth, el.naturalHeight);
    };
    el.onerror = () => {
      if (cancelled) return;
      setBlank(null);
      setError("Mockup görseli yüklenemedi.");
    };
    el.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  // Yerlesik ornek (murekkep varyantina gore).
  const sample = useMemo(() => (typeof document === "undefined" ? null : makeSampleDesign(ink)), [ink]);

  // Secilen bitmap'i degisimde/unmount'ta serbest birak.
  useEffect(() => {
    return () => custom?.close();
  }, [custom]);

  const design: DrawableImage | null = custom
    ? { source: custom, width: custom.width, height: custom.height }
    : sample
      ? { source: sample, width: sample.width, height: sample.height }
      : null;

  // Son girdiler ref'te; cizim kisitlamali (surukleme sirasinda da akar) + rAF.
  const latest = useRef({ blank, design, areas, aspect });
  useEffect(() => {
    latest.current = { blank, design, areas, aspect };
  });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) return; // bekleyen cizim zaten en son girdiyi okuyacak
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const canvas = canvasRef.current;
        const { blank: b, design: d, areas: ar, aspect: asp } = latest.current;
        if (!canvas) return;
        const W = asp >= 1 ? PREVIEW_LONG_SIDE : Math.max(1, Math.round(PREVIEW_LONG_SIDE * asp));
        const H = asp >= 1 ? Math.max(1, Math.round(PREVIEW_LONG_SIDE / asp)) : PREVIEW_LONG_SIDE;
        try {
          if (!b) {
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.fillStyle = "#e5e7eb";
              ctx.fillRect(0, 0, W, H);
            }
            return;
          }
          composeToCanvas(canvas, {
            blank: { source: b, width: b.naturalWidth, height: b.naturalHeight },
            items: d ? ar.map((area) => ({ area, image: d })) : [],
            width: W,
            height: H,
          });
          setError("");
        } catch (e) {
          setError(e instanceof Error ? e.message : "Önizleme çizilemedi.");
        }
      });
    }, THROTTLE_MS);
  }, [areas, blank, sample, custom, aspect]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      timerRef.current = null;
      rafRef.current = null;
    };
  }, []);

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setFileError("");
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setFileError("PNG, JPG veya WebP seçin.");
      return;
    }
    try {
      const bmp = await createImageBitmap(file);
      setCustom(bmp);
      setCustomName(file.name);
    } catch {
      setFileError("Dosya okunamadı.");
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Canlı önizleme</p>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Örnek tasarım">
          {!custom && (
            <>
              <span className="mr-1 text-xs text-muted-foreground">Mürekkep</span>
              <Button type="button" size="xs" variant={ink === "dark" ? "default" : "outline"} aria-pressed={ink === "dark"} onClick={() => setInk("dark")}>
                Koyu
              </Button>
              <Button type="button" size="xs" variant={ink === "light" ? "default" : "outline"} aria-pressed={ink === "light"} onClick={() => setInk("light")}>
                Açık
              </Button>
            </>
          )}
          <Button type="button" size="xs" variant="outline" onClick={() => fileRef.current?.click()}>
            <ImageUp /> Tasarım seç…
          </Button>
          {custom && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => {
                setCustom(null);
                setCustomName("");
              }}
            >
              Örneğe dön
            </Button>
          )}
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => {
            void pickFile(e.target.files?.[0]);
            e.target.value = "";
          }} />
        </div>
      </div>
      <canvas
        ref={canvasRef}
        data-testid="placement-preview"
        aria-label="Gerçekçi mockup önizlemesi"
        className="mx-auto block h-auto rounded-md border bg-muted"
        style={{ width: `min(100%, calc(60vh * ${aspect}))` }}
      />
      {(error || fileError) && <p className="text-xs text-destructive">{error || fileError}</p>}
      <p className="text-xs text-muted-foreground">
        {custom ? `Seçilen tasarım: ${customName} (yalnızca tarayıcıda, yüklenmez). ` : ""}
        Önizleme nihai mockup ile aynı çiziciyi kullanır: perspektif, kumaş gölgesi ve kıvrım dahil, tüm kutular (Ön/Arka/Kol) gösterilir.
      </p>
    </div>
  );
}
