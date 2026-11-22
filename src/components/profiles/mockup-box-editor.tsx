"use client";

import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  AlertTriangle,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Move3d,
  Square,
  Trash2,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DETECT_MAX_SIDE, LOW_CONFIDENCE, detectPrintArea, roleForViewLabel } from "@/lib/mockups/detect";
import { MockupLivePreview } from "@/components/profiles/mockup-live-preview";
import {
  ALIGN_H_LABELS,
  ALIGN_V_LABELS,
  DEFAULT_MINI_SCALE,
  MAX_MINI_SCALE,
  MAX_PRINT_AREAS,
  MIN_MINI_SCALE,
  PRINT_ROLES,
  PRINT_ROLE_LABELS,
  PRINT_SIZES,
  PRINT_SIZE_LABELS,
  areaMiniScale,
  areaRotation,
  areaShading,
  areaSize,
  areaWarp,
  defaultBoxForRole,
  isValidRect,
  moveQuad,
  moveRect,
  newBoxId,
  normalizeAngle,
  normalizeRect,
  quadBounds,
  rectToQuad,
  resetToRect,
  resizeRotatedRect,
  rotationFromPointer,
  setQuadCorner,
  snapAngle,
  type AlignH,
  type AlignV,
  type Handle,
  type Point,
  type PrintArea,
  type PrintRole,
  type Quad,
  type Rect,
} from "@/lib/mockups/geometry";

const ROLE_COLOR: Record<PrintRole, string> = {
  front: "#2563eb",
  back: "#16a34a",
  sleeve_right_inner: "#9333ea",
  sleeve_left_inner: "#db2777",
  sleeve: "#ea580c",
  sleeve_left_outer: "#ca8a04",
  collar: "#0891b2",
  pocket: "#65a30d",
  shoulder_right: "#e11d48",
  shoulder_left: "#0d9488",
};

const ALIGN_H_BUTTONS: { v: AlignH; Icon: LucideIcon }[] = [
  { v: "left", Icon: AlignStartVertical },
  { v: "center", Icon: AlignCenterVertical },
  { v: "right", Icon: AlignEndVertical },
];
const ALIGN_V_BUTTONS: { v: AlignV; Icon: LucideIcon }[] = [
  { v: "top", Icon: AlignStartHorizontal },
  { v: "middle", Icon: AlignCenterHorizontal },
  { v: "bottom", Icon: AlignEndHorizontal },
];

/** Yeni kutunun varsayilan hizasi: on/arka goguse (ust-orta), diger yerlesimler kutunun ortasina. */
const defaultAlign = (role: PrintRole): { alignH: AlignH; alignV: AlignV } =>
  role === "front" || role === "back" ? { alignH: "center", alignV: "top" } : { alignH: "center", alignV: "middle" };

const HANDLES: { h: Handle; style: React.CSSProperties; cursor: string }[] = [
  { h: "nw", style: { left: 0, top: 0 }, cursor: "nwse-resize" },
  { h: "ne", style: { left: "100%", top: 0 }, cursor: "nesw-resize" },
  { h: "sw", style: { left: 0, top: "100%" }, cursor: "nesw-resize" },
  { h: "se", style: { left: "100%", top: "100%" }, cursor: "nwse-resize" },
];

type Drag =
  | { mode: "draw"; start: Point }
  | { mode: "move"; id: string; start: Point; orig: Rect }
  | { mode: "resize"; id: string; handle: Handle; orig: PrintArea }
  | { mode: "rotate"; id: string }
  | { mode: "qcorner"; id: string; index: number }
  | { mode: "qmove"; id: string; start: Point; orig: Quad };

const HANDLE_LABELS: Record<Handle, string> = { nw: "sol üst", ne: "sağ üst", sw: "sol alt", se: "sağ alt" };
const QUAD_LABELS = ["sol üst", "sağ üst", "sağ alt", "sol alt"];

/** Kismi guncelleme; degeri undefined olan anahtarlar kutudan silinir (ör. rotation: 0 yazilmaz). */
function mergeArea(a: PrintArea, p: Partial<Record<keyof PrintArea, unknown>>): PrintArea {
  const n: Record<string, unknown> = { ...a, ...p };
  for (const k of Object.keys(p)) if (p[k as keyof PrintArea] === undefined) delete n[k];
  return n as PrintArea;
}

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
  viewLabel,
}: {
  imageUrl: string;
  /** Gorunum etiketi (Ön/Arka/Kol): otomatik onerinin rolunu belirler */
  viewLabel?: string;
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
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectMsg, setDetectMsg] = useState<string | null>(null);
  const detectSeq = useRef(0);
  const autoTried = useRef(false);

  const aspect = natural ? natural.w / natural.h : fallbackAspect > 0 ? fallbackAspect : 0.75;
  const selected = areas.find((a) => a.id === selectedId) ?? null;
  const usedRoles = new Set(areas.map((a) => a.role));

  function toRel(e: { clientX: number; clientY: number }): Point {
    const r = surfaceRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }

  function patch(id: string, p: Partial<Record<keyof PrintArea, unknown>>) {
    onChange(areas.map((a) => (a.id === id ? mergeArea(a, p) : a)));
  }

  /** Quad'i uygular ve x/y/w/h'i sinir kutusuyla senkron tutar. */
  function quadPatch(quad: Quad): Partial<PrintArea> {
    return { quad, ...quadBounds(quad) };
  }

  async function runDetect() {
    const seq = ++detectSeq.current;
    setDetectMsg(null);
    const role = roleForViewLabel(viewLabel);
    if (role === null) {
      setSuggestion(null);
      setDetectMsg("Kol görünümü için otomatik öneri yapılmaz; kutuyu elle çizin.");
      return;
    }
    setDetecting(true);
    try {
      const px = await loadPixels(imageUrl);
      if (seq !== detectSeq.current) return;
      const res = detectPrintArea(px.data, px.w, px.h);
      if (!res.ok) {
        setSuggestion(null);
        setDetectMsg(`Baskı alanı bulunamadı${res.reason ? `: ${res.reason}` : ""}. Kutuyu elle çizin.`);
        return;
      }
      setSuggestion({ box: res.box, rotation: res.rotationDeg, role, confidence: res.confidence, reason: res.reason });
    } catch {
      if (seq === detectSeq.current) setDetectMsg("Görsel okunamadı; otomatik öneri yapılamadı.");
    } finally {
      if (seq === detectSeq.current) setDetecting(false);
    }
  }

  // Kutusu olmayan mockup acildiginda bir kez otomatik oner (kaydetmez; kullanici onaylar).
  useEffect(() => {
    if (autoTried.current || areas.length > 0) return;
    autoTried.current = true;
    void runDetect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applySuggestion(select: boolean) {
    if (!suggestion || areas.length >= MAX_PRINT_AREAS || usedRoles.has(suggestion.role)) return;
    const id = newBoxId();
    const rot = suggestion.rotation;
    onChange([...areas, { id, role: suggestion.role, ...suggestion.box, ...defaultAlign(suggestion.role), ...(rot !== 0 ? { rotation: rot } : {}) }]);
    if (select) setSelectedId(id);
    setSuggestion(null);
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
      const hv = handleEl.dataset.handle!;
      if (hv === "rotate" && !box.quad) dragRef.current = { mode: "rotate", id };
      else if (/^q[0-3]$/.test(hv) && box.quad) dragRef.current = { mode: "qcorner", id, index: Number(hv[1]) };
      else if (hv === "nw" || hv === "ne" || hv === "sw" || hv === "se") dragRef.current = { mode: "resize", id, handle: hv, orig: box };
      else return;
    } else if (boxEl) {
      const id = boxEl.dataset.box!;
      const box = areas.find((a) => a.id === id);
      if (!box) return;
      setSelectedId(id);
      dragRef.current = box.quad ? { mode: "qmove", id, start: p, orig: box.quad } : { mode: "move", id, start: p, orig: box };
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
      patch(d.id, moveRect(d.orig, p.x - d.start.x, p.y - d.start.y));
    } else if (d.mode === "resize") {
      // Donmus kutuda imlec yerel (donmemis) cerceveye cevrilir; karsi kose dunyada sabit kalir.
      patch(d.id, resizeRotatedRect(d.orig, d.handle, p, aspect, 1));
    } else if (d.mode === "rotate") {
      const box = areas.find((a) => a.id === d.id);
      const r = surfaceRef.current!.getBoundingClientRect();
      if (!box) return;
      const center = { x: (box.x + box.w / 2) * r.width, y: (box.y + box.h / 2) * r.height };
      let deg = rotationFromPointer(center, { x: e.clientX - r.left, y: e.clientY - r.top });
      deg = e.shiftKey ? snapAngle(deg, 15) : Math.round(deg * 10) / 10; // 0,1 derece yeterli
      patch(d.id, { rotation: deg === 0 ? undefined : deg });
    } else if (d.mode === "qmove") {
      patch(d.id, quadPatch(moveQuad(d.orig, p.x - d.start.x, p.y - d.start.y)));
    } else {
      const box = areas.find((a) => a.id === d.id);
      if (!box?.quad) return;
      const next = setQuadCorner(box.quad, d.index, p);
      if (next !== box.quad) patch(d.id, quadPatch(next)); // gecersiz (konveks olmayan) hareket uygulanmaz
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    dragRef.current = null;
    if (surfaceRef.current?.hasPointerCapture(e.pointerId)) surfaceRef.current.releasePointerCapture(e.pointerId);
    if (d?.mode === "draw") {
      const r = normalizeRect(d.start, toRel(e));
      setDraft(null);
      if (isValidRect(r) && usedRoles.size < PRINT_ROLES.length) {
        const used = new Set(areas.map((a) => a.role));
        const role: PrintRole = PRINT_ROLES.find((x) => !used.has(x)) ?? "front";
        const id = newBoxId();
        onChange([...areas, { id, role, ...r, ...defaultAlign(role) }]);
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
      patch(selected.id, selected.quad ? quadPatch(moveQuad(selected.quad, m[0], m[1])) : moveRect(selected, m[0], m[1]));
    }
  }

  /** Yerlesim dugmesi: kutusu varsa secer, yoksa makul bir varsayilan kutuyla ekleyip secer (yerlesim basina bir kutu). */
  function onPlacementClick(role: PrintRole) {
    const existing = areas.find((a) => a.role === role);
    if (existing) {
      setSelectedId(existing.id);
      return;
    }
    if (areas.length >= MAX_PRINT_AREAS) return;
    const id = newBoxId();
    onChange([...areas, { id, role, ...defaultBoxForRole(role), ...defaultAlign(role) }]);
    setSelectedId(id);
  }

  function remove(id: string) {
    onChange(areas.filter((a) => a.id !== id));
    setSelectedId(null);
  }

  function toQuadMode(a: PrintArea) {
    // Yalnizca oran onemli (donme piksel uzayinda): genislik = aspect, yukseklik = 1.
    patch(a.id, { rotation: undefined, ...quadPatch(rectToQuad(a, aspect, 1)) });
  }

  function backToRect(a: PrintArea) {
    onChange(areas.map((x) => (x.id === a.id ? resetToRect(x) : x)));
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border p-3" data-testid="placement-toolbar">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Baskı boyutu">
            {PRINT_SIZES.map((sz) => {
              const on = selected !== null && areaSize(selected) === sz;
              return (
                <Button
                  key={sz}
                  type="button"
                  size="sm"
                  variant={on ? "default" : "outline"}
                  disabled={!selected}
                  role="checkbox"
                  aria-checked={on}
                  data-testid={`size-${sz}`}
                  onClick={() => selected && patch(selected.id, { size: sz === "full" ? undefined : sz })}
                >
                  <span className={`flex size-3.5 items-center justify-center rounded-sm border text-[10px] leading-none ${on ? "border-primary-foreground" : "border-current"}`} aria-hidden="true">
                    {on ? "✓" : ""}
                  </span>
                  {PRINT_SIZE_LABELS[sz]}
                </Button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Hizalama">
            {[...ALIGN_H_BUTTONS.map((b) => ({ ...b, axis: "h" as const })), ...ALIGN_V_BUTTONS.map((b) => ({ ...b, axis: "v" as const }))].map(({ v, Icon, axis }) => {
              const label = axis === "h" ? ALIGN_H_LABELS[v as AlignH] : ALIGN_V_LABELS[v as AlignV];
              const on = selected !== null && (axis === "h" ? selected.alignH === v : selected.alignV === v);
              return (
                <Button
                  key={`${axis}-${v}`}
                  type="button"
                  size="icon-sm"
                  variant={on ? "default" : "outline"}
                  disabled={!selected}
                  aria-pressed={on}
                  aria-label={label}
                  title={label}
                  data-testid={`align-${v}`}
                  onClick={() => selected && patch(selected.id, axis === "h" ? { alignH: v } : { alignV: v })}
                >
                  <Icon />
                </Button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Baskı yerleşimleri">
          {PRINT_ROLES.map((r) => {
            const box = areas.find((a) => a.role === r);
            const isSel = box !== undefined && box.id === selectedId;
            return (
              <Button
                key={r}
                type="button"
                size="sm"
                variant={box ? "default" : "outline"}
                className={isSel ? "ring-2 ring-ring ring-offset-2 ring-offset-background" : undefined}
                aria-pressed={isSel}
                data-testid={`placement-${r}`}
                data-has-box={box ? "true" : "false"}
                onClick={() => onPlacementClick(r)}
              >
                {PRINT_ROLE_LABELS[r]}
              </Button>
            );
          })}
        </div>
      </div>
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
              const z = active ? 10 : 1;
              if (a.quad) {
                const q = a.quad;
                return (
                  <Fragment key={a.id}>
                    <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ zIndex: z }} aria-hidden="true">
                      <polygon
                        data-box={a.id}
                        data-testid="print-box"
                        data-role={a.role}
                        points={q.map((pt) => `${pt.x * 100},${pt.y * 100}`).join(" ")}
                        fill={color}
                        fillOpacity={active ? 0.2 : 0.12}
                        stroke={color}
                        strokeWidth={2}
                        strokeDasharray={active ? undefined : "5 4"}
                        vectorEffect="non-scaling-stroke"
                        style={{ pointerEvents: "all", cursor: "move" }}
                      />
                    </svg>
                    <span
                      className="pointer-events-none absolute rounded-br px-1 text-[10px] font-semibold text-white"
                      style={{ left: `${q[0].x * 100}%`, top: `${q[0].y * 100}%`, background: color, zIndex: z }}
                    >
                      {PRINT_ROLE_LABELS[a.role]}
                    </span>
                    {active &&
                      q.map((pt, i) => (
                        <span
                          key={i}
                          data-box={a.id}
                          data-handle={`q${i}`}
                          role="button"
                          aria-label={`Köşe: ${QUAD_LABELS[i]}`}
                          className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow sm:size-3.5"
                          style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%`, background: color, cursor: "crosshair", touchAction: "none", zIndex: 11 }}
                        />
                      ))}
                  </Fragment>
                );
              }
              const rot = areaRotation(a);
              return (
                <div
                  key={a.id}
                  data-box={a.id}
                  data-testid="print-box"
                  data-role={a.role}
                  className="absolute"
                  style={{
                    transform: rot ? `rotate(${rot}deg)` : undefined,
                    transformOrigin: "50% 50%",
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
                  {active && (
                    <>
                      <span className="pointer-events-none absolute left-1/2 w-0.5 -translate-x-1/2" style={{ top: -22, height: 22, background: color }} />
                      <span
                        data-handle="rotate"
                        role="button"
                        aria-label="Döndür (Shift: 15 derece adım)"
                        className="absolute left-1/2 size-4 -translate-x-1/2 rounded-full border-2 border-white shadow"
                        style={{ top: -30, background: color, cursor: "grab", touchAction: "none" }}
                      />
                    </>
                  )}
                  {active &&
                    HANDLES.map((hd) => (
                      <span
                        key={hd.h}
                        data-handle={hd.h}
                        role="button"
                        aria-label={`Boyutlandır: ${HANDLE_LABELS[hd.h]}`}
                        className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow sm:size-3"
                        style={{ ...hd.style, background: color, cursor: hd.cursor, touchAction: "none" }}
                      />
                    ))}
                </div>
              );
            })}
            {suggestion && (
              <div
                data-testid="suggested-box"
                className="pointer-events-none absolute"
                style={{
                  left: `${suggestion.box.x * 100}%`,
                  top: `${suggestion.box.y * 100}%`,
                  width: `${suggestion.box.w * 100}%`,
                  height: `${suggestion.box.h * 100}%`,
                  transform: suggestion.rotation ? `rotate(${suggestion.rotation}deg)` : undefined,
                  transformOrigin: "50% 50%",
                  border: `2px dashed ${ROLE_COLOR[suggestion.role]}`,
                  background: `${ROLE_COLOR[suggestion.role]}14`,
                  zIndex: 12,
                }}
              />
            )}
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
            <div className="mb-3 space-y-2 border-b pb-3">
              <Button type="button" size="sm" variant="outline" disabled={detecting} onClick={() => void runDetect()} data-testid="auto-detect">
                <Wand2 /> {detecting ? "Aranıyor…" : "Otomatik bul"}
              </Button>
              {detectMsg && <p className="text-xs text-muted-foreground">{detectMsg}</p>}
              {suggestion && (
                <div className="space-y-2 rounded-md border border-dashed p-2" data-testid="suggestion-panel">
                  <p className="text-xs font-medium">
                    Önerilen {PRINT_ROLE_LABELS[suggestion.role].toLocaleLowerCase("tr")} baskı alanı (kesikli kutu)
                  </p>
                  {suggestion.confidence < LOW_CONFIDENCE && (
                    <p className="flex items-start gap-1 text-xs text-destructive">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Emin değilim, kontrol edin.
                      {suggestion.reason ? ` (${suggestion.reason})` : ""}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <Button type="button" size="sm" disabled={areas.length >= MAX_PRINT_AREAS} onClick={() => applySuggestion(false)}>
                      Onayla
                    </Button>
                    <Button type="button" size="sm" variant="outline" disabled={areas.length >= MAX_PRINT_AREAS} onClick={() => applySuggestion(true)}>
                      Düzelt
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setSuggestion(null)}>
                      Yok say
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Onayladığınızda kutu eklenir; kaydetmek için Kaydet&apos;e basın.</p>
                </div>
              )}
            </div>
            {selected ? (
              <div className="space-y-3">
                {areaSize(selected) === "mini" && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="box-mini-scale" className="font-medium">
                        Mini boyut
                      </label>
                      <span className="tabular-nums text-muted-foreground">%{Math.round(areaMiniScale(selected) * 100)}</span>
                    </div>
                    <input
                      id="box-mini-scale"
                      data-testid="mini-scale"
                      type="range"
                      min={Math.round(MIN_MINI_SCALE * 100)}
                      max={Math.round(MAX_MINI_SCALE * 100)}
                      step={5}
                      value={Math.round(areaMiniScale(selected) * 100)}
                      onChange={(e) => {
                        const v = Math.min(MAX_MINI_SCALE, Math.max(MIN_MINI_SCALE, Number(e.target.value) / 100));
                        patch(selected.id, { miniScale: Math.abs(v - DEFAULT_MINI_SCALE) < 1e-9 ? undefined : v });
                      }}
                      className="h-2 w-full cursor-pointer accent-primary"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="box-role" className="text-xs font-medium">
                    Yerleşim
                  </label>
                  <select
                    id="box-role"
                    data-testid="role-select"
                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm"
                    value={selected.role}
                    onChange={(e) => patch(selected.id, { role: e.target.value })}
                  >
                    {PRINT_ROLES.filter((r) => r === selected.role || !usedRoles.has(r)).map((r) => (
                      <option key={r} value={r}>
                        {PRINT_ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium">Şekil</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selected.quad ? (
                      <Button type="button" size="sm" variant="outline" onClick={() => backToRect(selected)} data-testid="quad-off">
                        <Square /> Düz dikdörtgene dön
                      </Button>
                    ) : (
                      <>
                        <Button type="button" size="sm" variant="outline" onClick={() => toQuadMode(selected)} data-testid="quad-on">
                          <Move3d /> 4 köşe
                        </Button>
                        <label className="flex items-center gap-1.5 text-xs" htmlFor="box-angle">
                          Açı
                          <Input
                            id="box-angle"
                            type="number"
                            min={-180}
                            max={180}
                            step={1}
                            className="h-7 w-20"
                            value={Math.round(areaRotation(selected))}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (e.target.value === "" || !Number.isFinite(v)) return;
                              const n = normalizeAngle(v);
                              patch(selected.id, { rotation: n === 0 ? undefined : n });
                            }}
                          />
                          °
                        </label>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {selected.quad
                      ? "Köşeleri sürükleyerek perspektif verin; gövdeyi sürükleyerek taşıyın."
                      : "Üstteki yuvarlak tutamaçla döndürün (Shift: 15° adım). Perspektif için “4 köşe”."}
                  </p>
                </div>
                <RangeField id="box-shading" label="Gölge şiddeti" value={areaShading(selected)} onChange={(v) => patch(selected.id, { shading: v })} />
                <RangeField id="box-warp" label="Kıvrım şiddeti" value={areaWarp(selected)} onChange={(v) => patch(selected.id, { warp: v })} />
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

          <MockupLivePreview imageUrl={imageUrl} aspect={aspect} areas={areas} onNatural={(w, h) => setNatural((n) => n ?? { w, h })} />
        </div>
      </div>
    </div>
  );
}

/** 0..1 degeri %0-100 kaydirici olarak gosterir (adim %5). */
function RangeField({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (v: number) => void }) {
  const pct = Math.round(value * 100);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <span className="tabular-nums text-muted-foreground">%{pct}</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={5}
        value={pct}
        onChange={(e) => onChange(Math.min(1, Math.max(0, Number(e.target.value) / 100)))}
        className="h-2 w-full cursor-pointer accent-primary"
      />
    </div>
  );
}

type Suggestion = { box: Rect; rotation: number; role: PrintRole; confidence: number; reason?: string };

/** Ayni kaynakli gorseli canvas'a cizip piksellerini okur (uzun kenar DETECT_MAX_SIDE'a indirilir). */
function loadPixels(url: string): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const long = Math.max(img.naturalWidth, img.naturalHeight);
      if (long <= 0) return reject(new Error("Görsel boyutu okunamadı."));
      const s = Math.min(1, DETECT_MAX_SIDE / long);
      const w = Math.max(1, Math.round(img.naturalWidth * s));
      const h = Math.max(1, Math.round(img.naturalHeight * s));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return reject(new Error("Canvas kullanılamıyor."));
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ data: ctx.getImageData(0, 0, w, h).data, w, h });
    };
    img.onerror = () => reject(new Error("Görsel yüklenemedi."));
    img.src = url;
  });
}
