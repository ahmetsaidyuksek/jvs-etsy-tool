"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  importProfilesAction,
  previewProfileImportAction,
  type ImportPreview,
} from "@/app/(dashboard)/profiles/actions";
import { cn } from "@/lib/utils";

type Preview = Extract<ImportPreview, { ok: true }> & { fileName: string };

export function ProfileImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  function reset() {
    setError(null);
    setPreview(null);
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
      const res = await previewProfileImportAction(fd);
      if (!res.ok) setError(res.error);
      else setPreview({ ...res, fileName: file.name });
    } catch {
      setError("Dosya yüklenemedi. Lütfen tekrar deneyin.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function commit() {
    if (!preview) return;
    setBusy(true);
    try {
      const res = await importProfilesAction(preview.inputs);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`${res.created} profil eklendi, ${res.updated} profil güncellendi.`);
      reset();
      onOpenChange(false);
      router.refresh();
    } catch {
      setError("İçe aktarma başarısız oldu.");
    } finally {
      setBusy(false);
    }
  }

  const badCount = preview ? preview.rows.filter((r) => r.errors.length > 0).length : 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return;
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Profilleri İçe Aktar</DialogTitle>
          <DialogDescription>
            Şablondaki sütunlara sahip bir .xlsx veya .csv dosyası seçin. Her satır bir profildir; aynı adlı profil
            güncellenir. Önce önizleme gösterilir, onaylamadan kaydedilmez.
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
            "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center text-sm transition-colors hover:bg-muted/50",
            dragging && "border-primary bg-muted",
          )}
        >
          {busy ? <Loader2 className="size-6 animate-spin" /> : <Upload className="size-6 text-muted-foreground" />}
          <span className="font-medium">{busy ? "İşleniyor…" : "Dosyayı buraya sürükleyin veya tıklayıp seçin"}</span>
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
          href="/api/profiles/template"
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

        {preview && (
          <div className="space-y-2">
            <p className="text-sm">
              <span className="font-medium">{preview.fileName}</span>: {preview.created} yeni, {preview.updated} güncellenecek
              {badCount > 0 && <span className="text-destructive">, {badCount} hatalı satır (atlanır)</span>}
            </p>
            {preview.warnings.map((w) => (
              <p key={w} className="text-sm text-muted-foreground">
                {w}
              </p>
            ))}
            <div className="max-h-72 overflow-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Satır</TableHead>
                    <TableHead>Ad</TableHead>
                    <TableHead>Özet</TableHead>
                    <TableHead>Durum</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.rows.map((r) => (
                    <TableRow key={r.line}>
                      <TableCell className="tabular-nums text-muted-foreground">{r.line}</TableCell>
                      <TableCell className="font-medium">{r.name || "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{r.summary}</TableCell>
                      <TableCell>
                        {r.errors.length > 0 ? (
                          <ul className="list-disc pl-4 text-xs text-destructive">
                            {r.errors.map((e) => (
                              <li key={e}>{e}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-xs">{r.exists ? "Güncellenecek" : "Yeni"}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Kapat
          </Button>
          <Button disabled={!preview || preview.inputs.length === 0 || busy} onClick={() => void commit()}>
            İçe aktar{preview && preview.inputs.length > 0 ? ` (${preview.inputs.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
