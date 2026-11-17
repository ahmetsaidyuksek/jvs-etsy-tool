"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  MAX_PRINT_AREAS,
  PRINT_ALIGNS,
  PRINT_ALIGN_LABELS,
  PRINT_ROLES,
  PRINT_ROLE_LABELS,
  isValidRect,
  moveRect,
  newBoxId,
  normalizeRect,
  placeDesign,
  resizeRect,
  type Handle,
  type Point,
  type PrintArea,
  type PrintRole,
  type Rect,
} from "@/lib/mockups/geometry";
import { cn } from "@/lib/utils";

const ROLE_COLOR: Record<PrintRole, string> = {
  front: "#2563eb",
  back: "#16a34a",
  sleeve: "#ea580c",
};

const HANDLES: { h: Handle; style: React.CSSProperties; cursor: string }[] = [
  { h: "nw", style: { left: 0, top: 0 }, cursor: "nwse-resize" },
  { h: "ne", style: { left: "100%", top: 0 }, cursor: "nesw-resize" },
  { h: "sw", style: { left: 0, top: "100%" }, cursor: "nesw-resize" },
  { h: "se", style: { left: "100%", top: "100%" }, cursor: "nwse-resize" },
];

/** Ornek tasarim oranlari (genislik / yukseklik); canli onizlemede kutulara yerlestirilir. */
const SAMPLE_ASPECTS = [
  { key: "square", label: "1:1", ratio: 1 },
  { key: "portrait", label: "4:5", ratio: 0.8 },
  { key: "landscape", label: "3:2", ratio: 1.5 },
] as const;

type Drag =
  | { mode: "draw"; start: Point }
  | { mode: "move"; id: string; start: Point; orig: Rect }
  | { mode: "resize"; id: string; handle: Handle; orig: Rect };

/**
 * Baski alani kutusu editoru. Bagimliliksiz: pointer olaylari + mutlak konumlu div'ler.
 * Kutular goreli (0..1) koordinatlarla tutulur. Bos alanda surukleyerek kutu cizilir; kutu tasinabilir,
 * kose tutamaclariyla boyutlandirilir, rolu/hizalamasi secilir, silinebilir. Altta canli onizleme canvas'i bulunur.
 */
export function MockupBoxEditor({
  imageUrl,
  fallbackAspect,
  areas,
  onChange,
}: {
  imageUrl: string;
  /** Gorsel yuklenene kadar kullanilacak genislik/yukseklik orani */
  fallbackAspect: number;
  areas: PrintArea[];
  onChange: (areas: PrintArea[]) => void;
}) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Rect | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [imgError, setImgError] = useState(false);
  const [sampleKey, setSampleKey] = useState<(typeof SAMPLE_ASPECTS)[number]["key"]>("portrait");

  const aspect = natural ? natural.w / natural.h : fallbackAspect > 0 ? fallbackAspect : 0.75;
  const selected = areas.find((a) => a.id === selectedId) ?? null;

  function toRel(e: { clientX: number; clientY: number }): Point {
    const r = surfaceRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }

  function patch(id: string, p: Partial<PrintArea>) {
    onChange(areas.map((a) => (a.id === id ? { ...a, ...p } : a)));
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const target = e.target as HTMLElement;
    const handleEl = target.closest<HTMLElement>("[data-handle]");
    const boxEl = target.closest<HTMLElement>("[data-box]");
    const p = toRel(e);
    if (handleEl && boxEl) {
      const id = boxEl.dataset.box!;
      const box = areas.find((a) => a.id === id);
      if (!box) return;
      setSelectedId(id);
      dragRef.current = { mode: "resize", id, handle: handleEl.dataset.handle as Handle, orig: box };
    } else if (boxEl) {
      const id = boxEl.dataset.box!;
      const box = areas.find((a) => a.id === id);
      if (!box) return;
      setSelectedId(id);
      dragRef.current = { mode: "move", id, start: p, orig: box };
    } else {
      setSelectedId(null);
      dragRef.current = { mode: "draw", start: p };
      setDraft(normalizeRect(p, p));
    }
    surfaceRef.current!.setPointerCapture(e.pointerId);
    surfaceRef.current!.focus({ preventScroll: true }); // Delete / ok tuslari icin (preventDefault odagi engeller)
    e.preventDefault();
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d) return;
    const p = toRel(e);
    if (d.mode === "draw") setDraft(normalizeRect(d.start, p));
    else if (d.mode === "move") {
      const r = moveRect(d.orig, p.x - d.start.x, p.y - d.start.y);
      onChange(areas.map((a) => (a.id === d.id ? { ...a, ...r } : a)));
    } else {
      const r = resizeRect(d.orig, d.handle, p);
      onChange(areas.map((a) => (a.id === d.id ? { ...a, ...r } : a)));
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    dragRef.current = null;
    if (surfaceRef.current?.hasPointerCapture(e.pointerId)) surfaceRef.current.releasePointerCapture(e.pointerId);
    if (d?.mode === "draw") {
      const r = normalizeRect(d.start, toRel(e));
      setDraft(null);
      if (isValidRect(r) && areas.length < MAX_PRINT_AREAS) {
        const used = new Set(areas.map((a) => a.role));
        const role: PrintRole = PRINT_ROLES.find((x) => !used.has(x)) ?? "front";
        const id = newBoxId();
        onChange([...areas, { id, role, ...r, align: "top-center" }]);
        setSelectedId(id);
      }
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!selected) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(selected.id);
      return;
    }
    const step = e.shiftKey ? 0.02 : 0.005;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = d[e.key];
    if (m) {
      e.preventDefault();
      patch(selected.id, moveRect(selected, m[0], m[1]));
    }
  }

  function remove(id: string) {
    onChange(areas.filter((a) => a.id !== id));
    setSelectedId(null);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Boş alanda sürükleyerek kutu çizin; kutuyu sürükleyip taşıyın, köşelerinden boyutlandırın. Seçiliyken ok tuşları ince ayar, Delete siler.
          </p>
          <div
            ref={surfaceRef}
            role="application"
            aria-label="Baskı alanı kutusu editörü"
            data-testid="box-surface"
            tabIndex={0}
            className="relative mx-auto select-none overflow-hidden rounded-md border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ aspectRatio: String(aspect), width: `min(100%, calc(65vh * ${aspect}))`, touchAction: "none", cursor: "crosshair" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Boş mockup"
              draggable={false}
              className="pointer-events-none absolute inset-0 size-full object-fill"
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0) setNatural({ w: img.naturalWidth, h: img.naturalHeight });
                setImgError(false);
              }}
              onError={() => setImgError(true)}
            />
            {imgError && (
              <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-muted-foreground">
                Görsel yüklenemedi (Drive bağlantısını kontrol edin).
              </p>
            )}
            {areas.map((a) => {
              const active = a.id === selectedId;
              const color = ROLE_COLOR[a.role];
              return (
                <div
                  key={a.id}
                  data-box={a.id}
                  data-testid="print-box"
                  data-role={a.role}
                  className="absolute"
                  style={{
                    left: `${a.x * 100}%`,
                    top: `${a.y * 100}%`,
                    width: `${a.w * 100}%`,
                    height: `${a.h * 100}%`,
                    border: `2px ${active ? "solid" : "dashed"} ${color}`,
                    background: `${color}${active ? "33" : "1f"}`,
                    cursor: "move",
                    // Secili kutu (ve tutamaclari) ustteki diger kutularin altinda kalmasin.
                    zIndex: active ? 10 : 1,
                  }}
                >
                  <span className="pointer-events-none absolute left-0 top-0 rounded-br px-1 text-[10px] font-semibold text-white" style={{ background: color }}>
                    {PRINT_ROLE_LABELS[a.role]}
                  </span>
                  {active &&
                    HANDLES.map((hd) => (
                      <span
                        key={hd.h}
                        data-handle={hd.h}
                        className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow sm:size-3"
                        style={{ ...hd.style, background: color, cursor: hd.cursor, touchAction: "none" }}
                      />
                    ))}
                </div>
              );
            })}
            {draft && (
              <div
                className="pointer-events-none absolute border-2 border-dashed border-primary bg-primary/10"
                style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }}
              />
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border p-3" data-testid="box-panel">
            {selected ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium">Rol</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Baskı alanı rolü">
                    {PRINT_ROLES.map((r) => (
                      <Button
                        key={r}
                        type="button"
                        size="sm"
                        variant={selected.role === r ? "default" : "outline"}
                        aria-pressed={selected.role === r}
                        data-testid={`role-${r}`}
                        onClick={() => patch(selected.id, { role: r })}
                      >
                        {PRINT_ROLE_LABELS[r]}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium">Hizalama</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hizalama">
                    {PRINT_ALIGNS.map((al) => (
                      <Button
                        key={al}
                        type="button"
                        size="sm"
                        variant={selected.align === al ? "default" : "outline"}
                        aria-pressed={selected.align === al}
                        data-testid={`align-${al}`}
                        onClick={() => patch(selected.id, { align: al })}
                      >
                        {PRINT_ALIGN_LABELS[al]}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Üst-orta: tasarım göğüs alanının üstüne yaslanır. Orta: kutunun tam ortasına yerleşir.
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" className="text-destructive" onClick={() => remove(selected.id)} data-testid="delete-box">
                  <Trash2 /> Kutuyu sil
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {areas.length === 0 ? "Henüz baskı kutusu yok. Görselin üzerinde sürükleyerek çizin." : "Düzenlemek için bir kutu seçin."}
              </p>
            )}
            <p className="mt-3 text-xs text-muted-foreground" data-testid="box-count">
              {areas.length}/{MAX_PRINT_AREAS} kutu
              {areas.length > 0 && ` · ${areas.map((a) => PRINT_ROLE_LABELS[a.role]).join(", ")}`}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">Canlı önizleme</p>
              <div className="flex items-center gap-1" role="group" aria-label="Örnek tasarım oranı">
                <span className="mr-1 text-xs text-muted-foreground">Örnek oran</span>
                {SAMPLE_ASPECTS.map((s) => (
                  <Button key={s.key} type="button" size="xs" variant={sampleKey === s.key ? "default" : "outline"} onClick={() => setSampleKey(s.key)}>
                    {s.label}
                  </Button>
                ))}
              </div>
            </div>
            <PlacementPreview
              imageUrl={imageUrl}
              aspect={aspect}
              areas={areas}
              sampleRatio={SAMPLE_ASPECTS.find((s) => s.key === sampleKey)!.ratio}
              onNatural={(w, h) => setNatural((n) => n ?? { w, h })}
            />
            <p className="text-xs text-muted-foreground">
              Tasarım dosyası kutuya &quot;sığdır&quot; (contain) ile yerleşir; burada örnek bir yer tutucu gösterilir.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Mockup gorselini ve her kutuya yerlestirilmis ornek tasarimi (damali yer tutucu + rol etiketi) canvas'a cizer. */
function PlacementPreview({
  imageUrl,
  aspect,
  areas,
  sampleRatio,
  onNatural,
}: {
  imageUrl: string;
  aspect: number;
  areas: PrintArea[];
  sampleRatio: number;
  onNatural: (w: number, h: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const el = new Image();
    el.onload = () => {
      if (cancelled) return;
      setImg(el);
      onNatural(el.naturalWidth, el.naturalHeight);
    };
    el.onerror = () => {
      if (!cancelled) setImg(null);
    };
    el.src = imageUrl;
    return () => {
      cancelled = true;
    };
    // onNatural yalnizca ilk olcum icin kullanilir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const W = 640;
    const H = Math.round(W / aspect);
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(0, 0, W, H);
    if (img) ctx.drawImage(img, 0, 0, W, H);
    for (const a of areas) {
      // Ornek tasarim: orani sampleRatio olan damali dikdortgen; kutuya contain + hizalama ile yerlesir.
      const r = placeDesign(a, W, H, sampleRatio * 1000, 1000, a.align);
      if (r.w <= 0) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      const cell = Math.max(6, Math.round(r.w / 12));
      for (let yy = 0, row = 0; yy < r.h; yy += cell, row++) {
        for (let xx = 0, col = 0; xx < r.w; xx += cell, col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? "rgba(255,255,255,0.85)" : "rgba(148,163,184,0.85)";
          ctx.fillRect(r.x + xx, r.y + yy, cell, cell);
        }
      }
      ctx.restore();
      ctx.strokeStyle = ROLE_COLOR[a.role];
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.font = `600 ${Math.max(11, Math.min(22, Math.round(r.w / 5)))}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = PRINT_ROLE_LABELS[a.role];
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(15,23,42,0.75)";
      ctx.fillRect(r.x + r.w / 2 - tw / 2 - 6, r.y + r.h / 2 - 11, tw + 12, 22);
      ctx.fillStyle = "#fff";
      ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2);
    }
  }, [img, areas, aspect, sampleRatio]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="placement-preview"
      className={cn("mx-auto block h-auto rounded-md border bg-muted")}
      style={{ width: `min(100%, calc(50vh * ${aspect}))` }}
    />
  );
}
