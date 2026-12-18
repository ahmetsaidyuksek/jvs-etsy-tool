"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Plus, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n/client";
import type { LibraryState, MockupColorDTO } from "@/lib/mockup-library/types";
import { cn } from "@/lib/utils";
import { DriveImportLibrary } from "./drive-import-library";
import { MockupFields, type MockupFieldsValue, type MockupFormOptions } from "./mockup-fields";

export type PickedFile = { key: string; file: File; url: string };
const ACCEPT = ["image/png", "image/jpeg", "image/webp"];
let seq = 0;

/**
 * "Upload mockup" penceresi: dosyalari sec / surukle, onizle, ayrintilari sec, "Upload".
 * Pencere hemen kapanir; asil Drive yuklemesi ust bilesende arka planda surer (onSubmit).
 */
export function MockupUploadDialog({
  open,
  onClose,
  defaults,
  colors,
  options,
  driveConnected,
  onSubmit,
  onState,
}: {
  open: boolean;
  onClose: () => void;
  /** Bulunulan model / renk ile dolu baslangic degerleri */
  defaults: MockupFieldsValue;
  colors: MockupColorDTO[];
  options: MockupFormOptions;
  driveConnected: boolean;
  /** Secilen dosyalar + ayrintilar; onizleme URL'leri artik ust bilesenindir (o serbest birakir) */
  onSubmit: (files: PickedFile[], fields: MockupFieldsValue) => void;
  onState: (s: LibraryState) => void;
}) {
  const t = useT();
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [fields, setFields] = useState<MockupFieldsValue>(defaults);
  const [active, setActive] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const handedOver = useRef(false);

  // Pencere her acildiginda bulunulan yerin degerleriyle baslar
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      setFields(defaults);
      handedOver.current = false;
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function add(list: File[]) {
    const imgs = list.filter((f) => ACCEPT.includes(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name));
    if (imgs.length === 0) return;
    const next = imgs.map((file) => ({ key: `p${++seq}`, file, url: URL.createObjectURL(file) }));
    setFiles((cur) => [...cur, ...next]);
    setActive((a) => a ?? next[0].key);
  }

  function remove(key: string) {
    setFiles((cur) => {
      const gone = cur.find((f) => f.key === key);
      if (gone) URL.revokeObjectURL(gone.url);
      const rest = cur.filter((f) => f.key !== key);
      if (active === key) setActive(rest[0]?.key ?? null);
      return rest;
    });
  }

  function close() {
    if (!handedOver.current) for (const f of files) URL.revokeObjectURL(f.url);
    setFiles([]);
    setActive(null);
    onClose();
  }

  function submit() {
    handedOver.current = true;
    onSubmit(files, fields);
    setFiles([]);
    setActive(null);
    onClose();
  }

  const shown = files.find((f) => f.key === active) ?? files[0];
  const color = colors.find((c) => c.id === fields.colorId);
  const ready = files.length > 0 && !!fields.colorId && driveConnected;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl" data-testid="upload-dialog">
        <DialogHeader>
          <DialogTitle>{t("mlib.upd.title")}</DialogTitle>
          <DialogDescription>{t("mlib.upd.description")}</DialogDescription>
        </DialogHeader>

        <input
          ref={input}
          type="file"
          accept={ACCEPT.join(",")}
          multiple
          hidden
          data-testid="mockup-input"
          onChange={(e) => {
            add(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />

        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* Sol: onizleme */}
          <div
            className="space-y-2"
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              add(Array.from(e.dataTransfer.files));
            }}
          >
            {shown ? (
              <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shown.url} alt={shown.file.name} className="size-full object-contain" />
                {color && (
                  <span className="absolute bottom-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-xs font-medium shadow-sm">{color.name}</span>
                )}
                {over && <div className="absolute inset-0 rounded-xl border-2 border-dashed border-primary bg-primary/10" />}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => input.current?.click()}
                className={cn(
                  "flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed text-muted-foreground transition-colors hover:border-primary hover:text-foreground",
                  over && "border-primary bg-primary/5 text-foreground",
                )}
                data-testid="upload-drop"
              >
                <ImagePlus className="size-10" />
                <span className="text-sm font-medium">{t("mlib.upd.drop")}</span>
                <span className="text-xs">{t("mlib.upd.dropHint")}</span>
              </button>
            )}

            {files.length > 0 && (
              <ul className="grid grid-cols-5 gap-2">
                {files.map((f) => (
                  <li key={f.key} className="relative">
                    <button
                      type="button"
                      onClick={() => setActive(f.key)}
                      className={cn("block aspect-square w-full overflow-hidden rounded-md border-2 bg-muted", shown?.key === f.key ? "border-primary" : "border-transparent")}
                      title={f.file.name}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={f.url} alt={f.file.name} className="size-full object-cover" />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(f.key)}
                      className="absolute -top-1.5 -right-1.5 rounded-full bg-foreground p-0.5 text-background shadow"
                      aria-label={t("mlib.upd.remove", { name: f.file.name })}
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={() => input.current?.click()}
                    className="flex aspect-square w-full items-center justify-center rounded-md border-2 border-dashed text-muted-foreground hover:border-primary hover:text-foreground"
                    aria-label={t("mlib.upd.addMore")}
                  >
                    <Plus className="size-5" />
                  </button>
                </li>
              </ul>
            )}
          </div>

          {/* Sag: ayrintilar */}
          <div className="space-y-3">
            <p className="text-sm font-medium">{t("mlib.upd.details")}</p>
            <MockupFields idPrefix="upd" value={fields} onChange={setFields} colors={colors} options={options} />
            {files.length > 1 && <p className="text-xs text-muted-foreground">{t("mlib.upd.sameForAll", { count: files.length })}</p>}
          </div>
        </div>

        {!driveConnected && (
          <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
            {t("mlib.client.driveNotConnected")}
          </p>
        )}

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <DriveImportLibrary colors={colors} options={options} defaults={fields} disabled={!driveConnected} onState={onState} />
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={close}>
              {t("mlib.upd.cancel")}
            </Button>
            <Button type="button" onClick={submit} disabled={!ready} data-testid="upload-submit">
              <Upload /> {t("mlib.upd.submit", { count: files.length })}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
