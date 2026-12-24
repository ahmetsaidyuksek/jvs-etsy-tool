"use client";

import { Crop, Download, FileUp, Loader2, Save, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { listTrimSkusAction, prepareTrimUploadAction, type TrimSkuOption } from "@/app/(dashboard)/catalog/trim/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import { decodeImage, downloadBlob, encodePng, zipBlobs } from "@/lib/imgtrim/browser";
import { ACCEPTED_TYPES, MAX_INPUT_BYTES, MAX_SIDE, TRIM_MIME, trimFileName, uniqueNames } from "@/lib/imgtrim/filenames";
import { DEFAULT_TRIM, detectTrim, trimImage, type Box, type Rgb, type TrimDetection, type TrimMode, type TrimSettings } from "@/lib/imgtrim/trim";
import { putFile } from "@/lib/uploads/browser";

type Props = {
  sections: { id: string; name: string; code: string }[];
  driveConnected: boolean;
};

type Status = "idle" | "processing" | "done" | "error";
type Result = { box: Box; width: number; height: number; margins: { top: number; right: number; bottom: number; left: number }; empty: boolean };
type Item = {
  id: string;
  name: string;
  blob: Blob;
  width: number;
  height: number;
  sku: { id: string; code: string } | null;
  status: Status;
  error?: string;
  detection?: TrimDetection;
  result?: Result;
  outBlob?: Blob;
  outUrl?: string;
};
type Backdrop = "checker" | "white" | "black";

const CHECKER: React.CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage: "linear-gradient(45deg,#d9d9d9 25%,transparent 25%,transparent 75%,#d9d9d9 75%),linear-gradient(45deg,#d9d9d9 25%,transparent 25%,transparent 75%,#d9d9d9 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,8px 8px",
};
const backdropStyle = (b: Backdrop): React.CSSProperties => (b === "checker" ? CHECKER : { backgroundColor: b === "white" ? "#ffffff" : "#000000" });
const hex = (c: Rgb) => `#${[c.r, c.g, c.b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
let seq = 0;
const newId = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`;
/** Buyuk gorsellerde arayuz donmasin diye hesaplamadan once bir kare bekle. */
const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

export function TrimTool({ sections, driveConnected }: Props) {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settings, setSettings] = useState<TrimSettings>(DEFAULT_TRIM);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [sectionId, setSectionId] = useState("");
  const [skus, setSkus] = useState<TrimSkuOption[] | null>(null);
  const [skusLoading, setSkusLoading] = useState(false);
  const [skuId, setSkuId] = useState("");
  const [skuFileId, setSkuFileId] = useState("");
  const [skuFetching, setSkuFetching] = useState(false);

  const tokens = useRef(new Map<string, number>());
  const [queueBusy, setQueueBusy] = useState<{ done: number; total: number } | null>(null);
  const [backdrop, setBackdrop] = useState<Backdrop>("checker");
  const [busy, setBusy] = useState<"zip" | "save" | null>(null);

  const selected = items.find((i) => i.id === selectedId) ?? null;
  const patch = useCallback((id: string, p: Partial<Item>) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        if (p.outUrl !== undefined && i.outUrl && i.outUrl !== p.outUrl) URL.revokeObjectURL(i.outUrl);
        return { ...i, ...p };
      }),
    );
  }, []);

  const beforeUrl = useMemo(() => (selected ? URL.createObjectURL(selected.blob) : null), [selected?.id, selected?.blob]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => (beforeUrl ? URL.revokeObjectURL(beforeUrl) : undefined), [beforeUrl]);
  useEffect(() => () => itemsRef.current.forEach((i) => i.outUrl && URL.revokeObjectURL(i.outUrl)), []);

  /** Tek gorseli kirpar (son istek kazanir). */
  const processItem = useCallback(
    async (id: string, cfg: TrimSettings): Promise<void> => {
      const item = itemsRef.current.find((i) => i.id === id);
      if (!item) return;
      const token = (tokens.current.get(id) ?? 0) + 1;
      tokens.current.set(id, token);
      patch(id, { status: "processing", error: undefined });
      try {
        await nextFrame();
        const img = await decodeImage(item.blob);
        if (tokens.current.get(id) !== token) return;
        const detection = detectTrim(img);
        const r = trimImage(img, cfg);
        const png = await encodePng(r.image);
        if (tokens.current.get(id) !== token) return;
        patch(id, {
          status: "done",
          detection,
          result: { box: r.box, width: r.image.width, height: r.image.height, margins: r.margins, empty: r.empty },
          outBlob: png,
          outUrl: URL.createObjectURL(png),
        });
      } catch (e) {
        if (tokens.current.get(id) === token) patch(id, { status: "error", error: e instanceof Error && e.message ? e.message : t("imgtrim.run.failed") });
      }
    },
    [patch, t],
  );

  // Secili gorsel ya da ayar degisince yeniden kirp
  useEffect(() => {
    if (!selectedId) return;
    const id = setTimeout(() => void processItem(selectedId, settings), 250);
    return () => clearTimeout(id);
  }, [selectedId, settings, processItem]);

  const addFiles = useCallback(
    async (files: { blob: Blob; name: string; sku: Item["sku"] }[]) => {
      setSourceError(null);
      const added: Item[] = [];
      const errors: string[] = [];
      for (const f of files) {
        if (!(ACCEPTED_TYPES as readonly string[]).includes(f.blob.type)) {
          errors.push(t("imgtrim.source.badType", { name: f.name }));
          continue;
        }
        if (f.blob.size > MAX_INPUT_BYTES) {
          errors.push(t("imgtrim.source.tooBig", { name: f.name }));
          continue;
        }
        try {
          const bmp = await createImageBitmap(f.blob);
          const { width, height } = bmp;
          bmp.close();
          if (Math.max(width, height) > MAX_SIDE) {
            errors.push(t("imgtrim.source.tooLarge", { name: f.name }));
            continue;
          }
          added.push({ id: newId(), name: f.name, blob: f.blob, width, height, sku: f.sku, status: "idle" });
        } catch {
          errors.push(`${f.name}: ${t("imgtrim.source.loadFailed")}`);
        }
      }
      if (errors.length) setSourceError(errors.join(" "));
      if (added.length) {
        setItems((prev) => [...prev, ...added]);
        setSelectedId((cur) => cur ?? added[0].id);
      }
    },
    [t],
  );

  const onFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    void addFiles(Array.from(list).map((f) => ({ blob: f, name: f.name, sku: null })));
  };

  const removeItem = (id: string) => {
    tokens.current.set(id, (tokens.current.get(id) ?? 0) + 1);
    const it = itemsRef.current.find((i) => i.id === id);
    if (it?.outUrl) URL.revokeObjectURL(it.outUrl);
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelectedId((cur) => (cur === id ? (itemsRef.current.find((i) => i.id !== id)?.id ?? null) : cur));
  };

  const clearAll = () => {
    itemsRef.current.forEach((i) => {
      tokens.current.set(i.id, (tokens.current.get(i.id) ?? 0) + 1);
      if (i.outUrl) URL.revokeObjectURL(i.outUrl);
    });
    setItems([]);
    setSelectedId(null);
  };

  const onSectionChange = async (id: string) => {
    setSectionId(id);
    setSkus(null);
    setSkuId("");
    setSkuFileId("");
    if (!id) return;
    setSkusLoading(true);
    const res = await listTrimSkusAction(id);
    setSkusLoading(false);
    if (res.ok) setSkus(res.data);
    else toast.error(res.error);
  };
  const skuOption = skus?.find((s) => s.id === skuId) ?? null;

  const loadSkuFile = async () => {
    const file = skuOption?.files.find((f) => f.id === skuFileId);
    if (!skuOption || !file) return;
    setSkuFetching(true);
    try {
      const res = await fetch(`/api/drive/file/${encodeURIComponent(file.id)}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setSourceError(body?.error ?? t("imgtrim.source.loadFailed"));
        return;
      }
      const blob = await res.blob();
      await addFiles([{ blob, name: file.fileName, sku: { id: skuOption.id, code: skuOption.code } }]);
    } catch {
      setSourceError(t("imgtrim.source.loadFailed"));
    } finally {
      setSkuFetching(false);
    }
  };

  const processAll = async () => {
    const ids = itemsRef.current.map((i) => i.id);
    setQueueBusy({ done: 0, total: ids.length });
    for (let k = 0; k < ids.length; k++) {
      await processItem(ids[k], settings);
      setQueueBusy({ done: k + 1, total: ids.length });
    }
    setQueueBusy(null);
  };

  const downloadOne = (it: Item) => {
    if (it.outBlob) downloadBlob(it.outBlob, trimFileName(it.name));
  };
  const downloadZip = async () => {
    const done = itemsRef.current.filter((i) => i.outBlob);
    if (done.length === 0) return toast.info(t("imgtrim.queue.noneDone"));
    setBusy("zip");
    try {
      const names = uniqueNames(done.map((i) => trimFileName(i.name)));
      downloadBlob(await zipBlobs(done.map((i, k) => ({ name: names[k], blob: i.outBlob as Blob }))), "kirpilmis_tasarimlar.zip");
    } catch {
      toast.error(t("imgtrim.output.failed"));
    } finally {
      setBusy(null);
    }
  };

  const saveToSku = async () => {
    if (!selected?.outBlob || !selected.sku) return;
    setBusy("save");
    try {
      const name = trimFileName(selected.name);
      const prepared = await prepareTrimUploadAction({ skuId: selected.sku.id, origin: window.location.origin, files: [{ name, size: selected.outBlob.size }] });
      if (!prepared.ok) throw new Error(prepared.error);
      await putFile(prepared.data[0].uploadUrl, selected.outBlob, TRIM_MIME, () => undefined);
      toast.success(t("imgtrim.output.saved", { sku: selected.sku.code }));
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t("imgtrim.output.saveFailed"));
    } finally {
      setBusy(null);
    }
  };

  const set = <K extends keyof TrimSettings>(key: K, value: TrimSettings[K]) => setSettings((s) => ({ ...s, [key]: value }));
  const selectCls = "h-8 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50";
  const detection = selected?.detection;
  const resolved = settings.mode === "auto" ? (detection?.mode ?? null) : settings.mode;
  const res = selected?.result;
  const pct = (n: number, d: number) => `${(n / d) * 100}%`;

  return (
    <div className="grid gap-4 xl:grid-cols-[24rem_1fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("imgtrim.source.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                onFiles(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm ${dragOver ? "border-primary bg-primary/5" : "border-border"}`}
            >
              <FileUp className="size-5 text-muted-foreground" />
              <p>{t("imgtrim.source.drop")}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                {t("imgtrim.source.pick")}
              </Button>
              <p className="text-xs text-muted-foreground">{t("imgtrim.source.hint")}</p>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  onFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>

            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium text-muted-foreground">{t("imgtrim.source.orSku")}</p>
              <select className={selectCls} value={sectionId} onChange={(e) => void onSectionChange(e.target.value)} aria-label={t("imgtrim.source.section")}>
                <option value="">{t("imgtrim.source.sectionPlaceholder")}</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
              {skusLoading && <p className="text-xs text-muted-foreground">{t("imgtrim.source.loadingSkus")}</p>}
              {skus && skus.length === 0 && <p className="text-xs text-muted-foreground">{t("imgtrim.source.noSkus")}</p>}
              {skus && skus.length > 0 && (
                <>
                  <select
                    className={selectCls}
                    value={skuId}
                    onChange={(e) => {
                      setSkuId(e.target.value);
                      setSkuFileId("");
                    }}
                    aria-label={t("imgtrim.source.sku")}
                  >
                    <option value="">{t("imgtrim.source.skuPlaceholder")}</option>
                    {skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                      </option>
                    ))}
                  </select>
                  {skuOption && (
                    <select className={selectCls} value={skuFileId} onChange={(e) => setSkuFileId(e.target.value)} aria-label={t("imgtrim.source.file")}>
                      <option value="">{t("imgtrim.source.filePlaceholder")}</option>
                      {skuOption.files.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label} — {f.fileName}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button type="button" size="sm" variant="outline" disabled={!skuFileId || skuFetching} onClick={() => void loadSkuFile()}>
                    {skuFetching ? <Loader2 className="animate-spin" /> : null}
                    {skuFetching ? t("imgtrim.source.loadingFile") : t("imgtrim.source.loadSku")}
                  </Button>
                </>
              )}
            </div>
            {sourceError && <p className="text-sm text-destructive">{sourceError}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("imgtrim.queue.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {items.length === 0 && <p className="text-xs text-muted-foreground">{t("imgtrim.queue.empty")}</p>}
            <ul className="max-h-64 space-y-1 overflow-auto">
              {items.map((i) => (
                <li key={i.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${i.id === selectedId ? "border-primary bg-primary/5" : "border-border"}`}>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelectedId(i.id)}>
                    <span className="block truncate text-xs font-medium">{i.name}</span>
                    <span className={`block text-[11px] ${i.status === "error" ? "text-destructive" : "text-muted-foreground"}`}>
                      {i.status === "processing" && <Loader2 className="mr-1 inline size-3 animate-spin" />}
                      {t(`imgtrim.queue.status.${i.status}`)}
                      {i.result ? ` · ${i.result.width}×${i.result.height}` : ""}
                      {i.error && i.status === "error" ? ` · ${i.error}` : ""}
                    </span>
                  </button>
                  <Button type="button" size="icon-xs" variant="ghost" disabled={!i.outBlob} aria-label={t("imgtrim.output.download")} onClick={() => downloadOne(i)}>
                    <Download />
                  </Button>
                  <Button type="button" size="icon-xs" variant="ghost" aria-label={t("imgtrim.queue.remove")} onClick={() => removeItem(i.id)}>
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
            {items.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="button" size="sm" disabled={queueBusy !== null} onClick={() => void processAll()}>
                  {queueBusy ? <Loader2 className="animate-spin" /> : <Crop />}
                  {queueBusy ? t("imgtrim.queue.processing", { done: queueBusy.done, total: queueBusy.total }) : t("imgtrim.queue.processAll")}
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={busy === "zip" || !items.some((i) => i.outBlob)} onClick={() => void downloadZip()}>
                  {busy === "zip" ? <Loader2 className="animate-spin" /> : <Download />}
                  {busy === "zip" ? t("imgtrim.queue.zipping") : t("imgtrim.queue.downloadAll")}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={clearAll}>
                  <Trash2 />
                  {t("imgtrim.queue.clear")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("imgtrim.settings.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <label className="block space-y-1">
              <span className="text-xs font-medium">{t("imgtrim.settings.mode")}</span>
              <select className={selectCls} value={settings.mode} onChange={(e) => set("mode", e.target.value as TrimMode)}>
                <option value="auto">{t("imgtrim.settings.auto")}</option>
                <option value="alpha">{t("imgtrim.settings.alpha")}</option>
                <option value="color">{t("imgtrim.settings.color")}</option>
              </select>
            </label>
            {detection && (
              <p className="text-xs font-medium">
                {detection.mode === "alpha" ? t("imgtrim.settings.detectedAlpha") : t("imgtrim.settings.detectedColor", { color: detection.bgColor ? hex(detection.bgColor) : "—" })}
                {detection.mode === "color" && detection.bgColor && <span className="ml-1 inline-block size-3 rounded border align-middle" style={{ backgroundColor: hex(detection.bgColor) }} />}
              </p>
            )}
            <p className="text-xs text-muted-foreground">{t("imgtrim.settings.modeNote")}</p>
            {resolved !== "color" && (
              <div>
                <label className="mb-1 block text-xs font-medium" htmlFor="trim-alpha">
                  {t("imgtrim.settings.alphaThreshold", { n: settings.alphaThreshold })}
                </label>
                <input id="trim-alpha" type="range" min={0} max={64} value={settings.alphaThreshold} onChange={(e) => set("alphaThreshold", Number(e.target.value))} className="w-full" />
                <p className="text-[11px] text-muted-foreground">{t("imgtrim.settings.alphaThresholdNote")}</p>
              </div>
            )}
            {resolved !== "alpha" && (
              <div>
                <label className="mb-1 block text-xs font-medium" htmlFor="trim-tol">
                  {t("imgtrim.settings.tolerance", { n: settings.tolerance })}
                </label>
                <input id="trim-tol" type="range" min={1} max={60} value={settings.tolerance} onChange={(e) => set("tolerance", Number(e.target.value))} className="w-full" />
                <p className="text-[11px] text-muted-foreground">{t("imgtrim.settings.toleranceNote")}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("imgtrim.preview.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">{t("imgtrim.localNote")}</p>
            <div className="flex items-center gap-1">
              {(["checker", "white", "black"] as const).map((b) => (
                <Button key={b} type="button" size="sm" variant={backdrop === b ? "default" : "outline"} onClick={() => setBackdrop(b)}>
                  {b === "checker" ? t("imgtrim.preview.bgChecker") : b === "white" ? t("imgtrim.preview.bgWhite") : t("imgtrim.preview.bgBlack")}
                </Button>
              ))}
            </div>
            {!selected ? (
              <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">{t("imgtrim.preview.empty")}</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-medium">
                    {t("imgtrim.preview.before")} · {selected.width}×{selected.height}
                  </p>
                  <div className="flex h-[60vh] items-center justify-center rounded-lg border bg-muted/30 p-2">
                    <div className="relative max-h-full max-w-full" style={{ aspectRatio: `${selected.width}/${selected.height}`, height: selected.height >= selected.width ? "100%" : undefined, width: selected.width > selected.height ? "100%" : undefined, ...backdropStyle(backdrop) }}>
                      {beforeUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={beforeUrl} alt="" className="absolute inset-0 size-full select-none" draggable={false} />
                      )}
                      {res && !res.empty && (
                        <div
                          className="pointer-events-none absolute border-2 border-dashed border-sky-500"
                          style={{ left: pct(res.box.x, selected.width), top: pct(res.box.y, selected.height), width: pct(res.box.width, selected.width), height: pct(res.box.height, selected.height) }}
                        />
                      )}
                    </div>
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium">
                    {t("imgtrim.preview.after")}
                    {res ? ` · ${res.width}×${res.height}` : ""}
                    {selected.status === "processing" && <Loader2 className="ml-1 inline size-3 animate-spin" />}
                  </p>
                  <div className="flex h-[60vh] items-center justify-center rounded-lg border bg-muted/30 p-2">
                    {selected.outUrl && res ? (
                      <div className="relative max-h-full max-w-full" style={{ aspectRatio: `${res.width}/${res.height}`, height: res.height >= res.width ? "100%" : undefined, width: res.width > res.height ? "100%" : undefined, ...backdropStyle(backdrop) }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={selected.outUrl} alt="" className="absolute inset-0 size-full select-none" draggable={false} />
                      </div>
                    ) : (
                      <p className="p-6 text-center text-sm text-muted-foreground">{selected.status === "processing" ? t("imgtrim.preview.working") : selected.status === "error" ? (selected.error ?? t("imgtrim.run.failed")) : t("imgtrim.preview.noResult")}</p>
                    )}
                  </div>
                </div>
              </div>
            )}
            {res?.empty && <p className="text-sm text-destructive">{t("imgtrim.preview.emptyResult")}</p>}
          </CardContent>
        </Card>

        {selected && res && (
          <Card>
            <CardHeader>
              <CardTitle>{t("imgtrim.stats.title")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p>{t("imgtrim.stats.size", { from: `${selected.width}×${selected.height}`, to: `${res.width}×${res.height}` })}</p>
              <p className="text-muted-foreground">{t("imgtrim.stats.trimmedOff", { n: Math.round((1 - (res.width * res.height) / (selected.width * selected.height)) * 100) })}</p>
              <p className="text-muted-foreground">{t("imgtrim.stats.margins", res.margins)}</p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{t("imgtrim.output.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-xs text-muted-foreground">{t("imgtrim.output.pngNote")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={!selected?.outBlob} onClick={() => selected && downloadOne(selected)}>
                <Download />
                {t("imgtrim.output.download")}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={!selected?.outBlob || !selected.sku || !driveConnected || busy === "save"} onClick={() => void saveToSku()}>
                {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}
                {busy === "save" ? t("imgtrim.output.saving") : t("imgtrim.output.saveToSku")}
              </Button>
            </div>
            {selected?.sku && selected.outBlob && <p className="text-xs text-muted-foreground">{t("imgtrim.output.saveHint", { name: trimFileName(selected.name) })}</p>}
            {selected && !selected.sku && <p className="text-xs text-muted-foreground">{t("imgtrim.output.noSku")}</p>}
            {selected?.sku && !driveConnected && <p className="text-xs text-muted-foreground">{t("imgtrim.output.noDrive")}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
