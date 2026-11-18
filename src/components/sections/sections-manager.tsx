"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ExternalLink, FolderPlus, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  createSectionAction,
  createSectionFolderAction,
  deleteSectionAction,
  renameSectionAction,
  syncSectionsAction,
} from "@/app/(dashboard)/bolumler/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SECTION_NAME_MAX, formatSkuCode, suggestSectionCode } from "@/lib/sections/code";
import { validateSectionTitle } from "@/lib/etsy/limits";
import type { SectionListItem } from "@/lib/sections/types";

type Props = {
  sections: SectionListItem[];
  etsyConnected: boolean;
  driveConnected: boolean;
};

export function SectionsManager({ sections, etsyConnected, driveConnected }: Props) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<SectionListItem | null>(null);
  const [deleting, setDeleting] = useState<SectionListItem | null>(null);
  const [pending, startTransition] = useTransition();
  const codes = useMemo(() => sections.map((s) => s.code), [sections]);

  function sync() {
    startTransition(async () => {
      const res = await syncSectionsAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const d = res.data!;
      toast.success(
        `Etsy'den eşleştirildi: ${d.linked} eşlendi, ${d.created} yeni oluşturuldu, ${d.localOnly} Etsy'de yok.`,
      );
      for (const w of d.warnings) toast.warning(w);
      router.refresh();
    });
  }

  function createFolder(id: string) {
    startTransition(async () => {
      const res = await createSectionFolderAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Drive klasörü oluşturuldu.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {!driveConnected && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Google Drive bağlı değil; bölümler için Drive klasörü oluşturulmayacak.{" "}
          <Link href="/settings" className="font-medium underline underline-offset-4">
            Ayarlar&apos;dan bağlayın
          </Link>
          .
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <Plus /> Yeni Bölüm
        </Button>
        <Button type="button" variant="outline" onClick={sync} disabled={!etsyConnected || pending}>
          <RefreshCw className={pending ? "animate-spin" : undefined} />
          Etsy&apos;den eşleştir
        </Button>
        {!etsyConnected && (
          <span className="text-sm text-muted-foreground">
            Etsy bağlı değil.{" "}
            <Link href="/settings" className="underline underline-offset-4">
              Ayarlar
            </Link>
          </span>
        )}
      </div>

      {sections.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <p className="font-medium">Henüz bölüm yok.</p>
          <p className="max-w-md text-sm text-muted-foreground">
            &quot;Yeni Bölüm&quot; ile oluşturun ya da Etsy mağazanızdaki bölümleri &quot;Etsy&apos;den eşleştir&quot; ile
            içe aktarın.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Bölüm</TableHead>
                <TableHead>Kod</TableHead>
                <TableHead className="text-right">SKU</TableHead>
                <TableHead>Sıradaki SKU</TableHead>
                <TableHead>Etsy</TableHead>
                <TableHead>Drive</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sections.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Link href={`/bolumler/${s.id}`} className="font-medium hover:underline">
                        {s.name}
                      </Link>
                      {!s.isActive && <Badge variant="secondary">Pasif</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono">{s.code}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.skuCount}</TableCell>
                  <TableCell className="font-mono text-muted-foreground">{s.nextSkuCode}</TableCell>
                  <TableCell>
                    <EtsyBadge linked={s.etsySectionId !== null} origin={s.origin} />
                  </TableCell>
                  <TableCell>
                    {s.driveFolderId ? (
                      <a
                        href={`https://drive.google.com/drive/folders/${s.driveFolderId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
                      >
                        <ExternalLink className="size-3.5" /> Drive&apos;da aç
                      </a>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!driveConnected || pending}
                        onClick={() => createFolder(s.id)}
                      >
                        <FolderPlus /> Klasör oluştur
                      </Button>
                    )}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="İşlemler" />}>
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditing(s)}>
                          <Pencil /> Düzenle
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" disabled={s.skuCount > 0} onClick={() => setDeleting(s)}>
                          <Trash2 /> {s.skuCount > 0 ? "Sil (tasarım var)" : s.origin === "imported" ? "Uygulamadan kaldır" : "Sil"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CreateDialog open={createOpen} onOpenChange={setCreateOpen} codes={codes} />
      <EditDialog section={editing} onClose={() => setEditing(null)} />
      <DeleteDialog section={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

export function EtsyBadge({ linked, origin }: { linked: boolean; origin?: "app" | "imported" }) {
  if (origin === "imported") {
    return (
      <Badge variant="secondary" title="Mağazadan içe aktarıldı; uygulama Etsy'deki bu bölümü hiçbir zaman değiştirmez/silmez">
        Etsy&apos;den
      </Badge>
    );
  }
  return linked ? (
    <Badge variant="default">Etsy ile eşli</Badge>
  ) : (
    <Badge variant="outline" title="Bu bölüm Etsy'ye gönderilmeyi bekliyor">
      Etsy&apos;de yok
    </Badge>
  );
}

function CreateDialog({
  open,
  onOpenChange,
  codes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  codes: string[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [pending, startTransition] = useTransition();

  const suggestion = useMemo(() => (name.trim() ? suggestSectionCode(name, codes) : ""), [name, codes]);
  const effectiveCode = codeTouched ? code : suggestion;

  function reset() {
    setName("");
    setCode("");
    setCodeTouched(false);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createSectionAction({ name, code: effectiveCode });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Bölüm oluşturuldu.");
      if (res.warning) toast.warning(res.warning);
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Yeni Bölüm</DialogTitle>
            <DialogDescription>
              Etsy mağaza bölümü adı (en fazla {SECTION_NAME_MAX} karakter) ve SKU ön eki olacak kısa kod.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="section-name">Bölüm adı</Label>
              <span className={`text-xs tabular-nums ${name.length > SECTION_NAME_MAX ? "text-destructive" : "text-muted-foreground"}`}>
                {name.length}/{SECTION_NAME_MAX}
              </span>
            </div>
            <Input
              id="section-name"
              value={name}
              maxLength={SECTION_NAME_MAX}
              autoFocus
              aria-invalid={name && validateSectionTitle(name) ? true : undefined}
              onChange={(e) => setName(e.target.value)}
              placeholder="Halloween"
            />
            {name && validateSectionTitle(name) && <p className="text-xs text-destructive">{validateSectionTitle(name)}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="section-code">Kod</Label>
            <Input
              id="section-code"
              value={effectiveCode}
              maxLength={6}
              className="font-mono uppercase"
              onChange={(e) => {
                setCodeTouched(true);
                setCode(e.target.value.toUpperCase());
              }}
              placeholder="HAL"
            />
            <p className="text-xs text-muted-foreground">
              2-6 karakter (A-Z, 0-9). İlk SKU:{" "}
              <span className="font-mono">{effectiveCode ? formatSkuCode(effectiveCode, 1) : "—"}</span>
            </p>
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>İptal</DialogClose>
            <Button type="submit" disabled={pending || validateSectionTitle(name) != null || effectiveCode.length < 2}>
              {pending ? "Oluşturuluyor..." : "Oluştur"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ section, onClose }: { section: SectionListItem | null; onClose: () => void }) {
  return (
    <Dialog open={section !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>{section && <EditForm key={section.id} section={section} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function EditForm({ section, onClose }: { section: SectionListItem; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(section.name);
  const [code, setCode] = useState(section.code);
  const [pending, startTransition] = useTransition();
  const codeLocked = section.nextSkuNumber !== 1;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await renameSectionAction({ id: section.id, name, code: codeLocked ? undefined : code });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Bölüm güncellendi.");
      if (res.warning) toast.warning(res.warning);
      onClose();
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Bölümü düzenle</DialogTitle>
        <DialogDescription>Ad değişince Drive klasörü de yeniden adlandırılır.</DialogDescription>
      </DialogHeader>
      {section.origin === "imported" && (
        <p role="note" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
          Bu bölüm Etsy mağazanızdan alındı. Yeniden adlandırma <strong>yalnızca bu uygulamada</strong> geçerlidir;
          Etsy&apos;deki bölüm adı değişmez.
        </p>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="edit-name">Bölüm adı</Label>
          <span className={`text-xs tabular-nums ${name.length > SECTION_NAME_MAX ? "text-destructive" : "text-muted-foreground"}`}>
            {name.length}/{SECTION_NAME_MAX}
          </span>
        </div>
        <Input
          id="edit-name"
          value={name}
          maxLength={SECTION_NAME_MAX}
          aria-invalid={validateSectionTitle(name) ? true : undefined}
          onChange={(e) => setName(e.target.value)}
        />
        {validateSectionTitle(name) && <p className="text-xs text-destructive">{validateSectionTitle(name)}</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="edit-code">Kod</Label>
        <Input
          id="edit-code"
          value={code}
          maxLength={6}
          disabled={codeLocked}
          className="font-mono uppercase"
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        {codeLocked && (
          <p className="text-xs text-muted-foreground">Kod, ilk SKU oluşturulduktan sonra değiştirilemez.</p>
        )}
      </div>
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>İptal</DialogClose>
        <Button type="submit" disabled={pending || validateSectionTitle(name) != null}>
          {pending ? "Kaydediliyor..." : "Kaydet"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteDialog({ section, onClose }: { section: SectionListItem | null; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function remove() {
    if (!section) return;
    startTransition(async () => {
      const res = await deleteSectionAction(section.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Bölüm silindi.");
      if (res.warning) toast.warning(res.warning);
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open={section !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{section?.origin === "imported" ? "Bölüm uygulamadan kaldırılsın mı?" : "Bölüm silinsin mi?"}</DialogTitle>
          <DialogDescription>
            {section?.origin === "imported"
              ? `"${section.name}" bölümü yalnızca bu uygulamadan kaldırılır; Etsy mağazanızdaki bölüm silinmez ve değişmez. `
              : `"${section?.name}" bölümü silinecek. `}
            Drive klasörü çöp kutusuna taşınır (kalıcı silinmez). Etsy&apos;deki bölüm etkilenmez.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>İptal</DialogClose>
          <Button variant="destructive" onClick={remove} disabled={pending}>
            <Trash2 /> {pending ? "Siliniyor..." : section?.origin === "imported" ? "Uygulamadan kaldır" : "Sil"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
