"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { parseImportFileAction } from "@/app/(dashboard)/bulk/actions";
import { normSku, validateRows, type BulkRow } from "@/lib/bulk/columns";
import { cn } from "@/lib/utils";

type Parsed = {
  fileName: string;
  rows: BulkRow[];
  warnings: string[];
  existingSkus: Set<string>;
};

export function ImportDialog({
  open,
  onOpenChange,
  gridSkus,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tabloda su an bulunan SKU'lar (normalize edilmis) */
  gridSkus: Set<string>;
  onImport: (rows: BulkRow[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);

  function reset() {
    setError(null);
    setParsed(null);
    setBusy(false);
    setDragging(false);
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    reset();
    if (!/\.(xlsx|csv)$/i.test(file.name)) {
      setError("Yalnızca .xlsx veya .csv dosyaları desteklenir.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Dosya 5 MB'den büyük olamaz.");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await parseImportFileAction(fd);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setParsed({
        fileName: file.name,
        rows: res.rows,
        warnings: res.warnings,
        existingSkus: new Set(res.existingSkus.map(normSku)),
      });
    } catch {
      setError("Dosya yüklenemedi. Lütfen tekrar deneyin.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const summary = (() => {
    if (!parsed) return null;
    const seen = new Set<string>();
    let updates = 0;
    let news = 0;
    for (const r of parsed.rows) {
      const k = normSku(r.sku);
      const matches = k && !seen.has(k) && (gridSkus.has(k) || parsed.existingSkus.has(k));
      if (k) seen.add(k);
      if (matches) updates++;
      else news++;
    }
    const bad = validateRows(parsed.rows).filter((e) => Object.keys(e).length > 0).length;
    return { news, updates, bad };
  })();

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return;
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Dosya İçe Aktar</DialogTitle>
          <DialogDescription>
            Şablondaki sütunlara sahip bir .xlsx veya .csv dosyası seçin. Satırlar tabloya kaydedilmemiş olarak
            eklenir; kaydetmeden önce inceleyebilirsiniz.
          </DialogDescription>
        </DialogHeader>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFile(e.dataTransfer.files[0]);
          }}
          className={cn(
            "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center text-sm transition-colors hover:bg-muted/50",
            dragging && "border-primary bg-muted",
          )}
        >
          {busy ? <Loader2 className="size-6 animate-spin" /> : <Upload className="size-6 text-muted-foreground" />}
          <span className="font-medium">{busy ? "Dosya okunuyor…" : "Dosyayı buraya sürükleyin veya tıklayıp seçin"}</span>
          <span className="text-muted-foreground">.xlsx veya .csv · en fazla 5 MB</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.csv"
          className="hidden"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />

        <a
          href="/templates/etsy-import-sablonu.xlsx"
          download
          className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
        >
          <FileSpreadsheet className="size-4" /> Şablonu indir (.xlsx)
        </a>

        {error && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        {parsed && summary && (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
            <p className="font-medium">{parsed.fileName}</p>
            <p>
              {summary.news} yeni, {summary.updates} güncellenecek (SKU eşleşti), {summary.bad} hatalı satır
            </p>
            {parsed.warnings.map((w) => (
              <p key={w} className="text-muted-foreground">
                {w}
              </p>
            ))}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Kapat
          </Button>
          <Button
            disabled={!parsed || parsed.rows.length === 0 || busy}
            onClick={() => {
              if (!parsed) return;
              onImport(parsed.rows);
              reset();
              onOpenChange(false);
            }}
          >
            Tabloya ekle
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
