"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, FolderPlus, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import {
  createSectionAction,
  createSectionFolderAction,
  renameSectionAction,
} from "@/app/(dashboard)/sections/actions";
import { DeleteDialog } from "@/components/trash/delete-dialog";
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
import { useT } from "@/lib/i18n/client";
import { SECTION_NAME_MAX, formatSkuCode, suggestSectionCode } from "@/lib/sections/code";
import { validateSectionTitle } from "@/lib/etsy/limits";
import type { SectionListItem } from "@/lib/sections/types";
import { SingleSelect } from "@/components/profiles/multi-select";

type Props = {
  sections: SectionListItem[];
  etsyConnected: boolean;
  driveConnected: boolean;
  /** Katalog ana turleri: bolumun Drive klasoru <kok>/<ana tur>/Designs altina acilir */
  categories?: { id: string; name: string }[];
};

export function SectionsManager({ sections, driveConnected, categories = [] }: Props) {
  const router = useRouter();
  const t = useT();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<SectionListItem | null>(null);
  const [deleting, setDeleting] = useState<SectionListItem | null>(null);
  const [pending, startTransition] = useTransition();
  const codes = useMemo(() => sections.map((s) => s.code), [sections]);

  function createFolder(id: string) {
    startTransition(async () => {
      const res = await createSectionFolderAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(t("sections.folderCreated"));
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {!driveConnected && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {t("sections.driveNotConnected")}{" "}
          <Link href="/settings" className="font-medium underline underline-offset-4">
            {t("sections.connectInSettings")}
          </Link>
          .
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <Plus /> {t("sections.newSection")}
        </Button>
      </div>

      {sections.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <p className="font-medium">{t("sections.emptyTitle")}</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {t("sections.emptyHint")}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("sections.th.section")}</TableHead>
                <TableHead>{t("sections.th.code")}</TableHead>
                <TableHead className="text-right">{t("sections.th.sku")}</TableHead>
                <TableHead>{t("sections.th.nextSku")}</TableHead>
                <TableHead>{t("sections.th.etsy")}</TableHead>
                <TableHead>{t("sections.th.drive")}</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sections.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Link href={`/sections/${s.id}`} className="font-medium hover:underline">
                        {s.name}
                      </Link>
                      {!s.isActive && <Badge variant="secondary">{t("sections.inactive")}</Badge>}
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
                        <ExternalLink className="size-3.5" /> {t("sections.openInDrive")}
                      </a>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!driveConnected || pending}
                        onClick={() => createFolder(s.id)}
                      >
                        <FolderPlus /> {t("sections.createFolder")}
                      </Button>
                    )}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t("sections.actions")} />}>
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditing(s)}>
                          <Pencil /> {t("sections.edit")}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(s)}>
                          <Trash2 /> {s.origin === "imported" ? t("sections.removeFromApp") : t("sections.delete")}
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

      <CreateDialog open={createOpen} onOpenChange={setCreateOpen} codes={codes} categories={categories} />
      <EditDialog section={editing} onClose={() => setEditing(null)} />
      <DeleteDialog
        target={
          deleting
            ? {
                kind: "section",
                ids: [deleting.id],
                title: deleting.origin === "imported" ? t("sections.deleteTitleImported", { name: deleting.name }) : t("sections.deleteTitle", { name: deleting.name }),
              }
            : null
        }
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

export function EtsyBadge({ linked, origin }: { linked: boolean; origin?: "app" | "imported" }) {
  const t = useT();
  if (origin === "imported") {
    return (
      <Badge variant="secondary" title={t("sections.badge.importedTitle")}>
        {t("sections.badge.imported")}
      </Badge>
    );
  }
  return linked ? (
    <Badge variant="default">{t("sections.badge.linked")}</Badge>
  ) : (
    <Badge variant="outline" title={t("sections.badge.missingTitle")}>
      {t("sections.badge.missing")}
    </Badge>
  );
}

function CreateDialog({
  open,
  onOpenChange,
  codes,
  categories,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  codes: string[];
  categories: { id: string; name: string }[];
}) {
  const router = useRouter();
  const t = useT();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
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
    if (pending) return;
    startTransition(async () => {
      const res = await createSectionAction({ name, code: effectiveCode, categoryId: categoryId || undefined });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(t("sections.create.created"));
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
            <DialogTitle>{t("sections.create.title")}</DialogTitle>
            <DialogDescription>
              {t("sections.create.description", { max: SECTION_NAME_MAX })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="section-name">{t("sections.create.name")}</Label>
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
          {categories.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor="section-category">{t("sections.create.category")}</Label>
              <SingleSelect id="section-category" value={categoryId} onChange={setCategoryId} options={categories.map((c) => ({ value: c.id, label: c.name }))} />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="section-code">{t("sections.create.code")}</Label>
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
              {t("sections.create.codeHint")}{" "}
              <span className="font-mono">{effectiveCode ? formatSkuCode(effectiveCode, 1) : "—"}</span>
            </p>
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>{t("sections.create.cancel")}</DialogClose>
            <Button type="submit" busy={pending} disabled={pending || validateSectionTitle(name) != null || effectiveCode.length < 2}>
              {pending ? t("sections.create.submitting") : t("sections.create.submit")}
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
  const t = useT();
  const [name, setName] = useState(section.name);
  const [code, setCode] = useState(section.code);
  const [pending, startTransition] = useTransition();
  const codeLocked = section.skuCount > 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    startTransition(async () => {
      const res = await renameSectionAction({ id: section.id, name, code: codeLocked ? undefined : code });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(t("sections.editDialog.updated"));
      if (res.warning) toast.warning(res.warning);
      onClose();
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t("sections.editDialog.title")}</DialogTitle>
        <DialogDescription>{t("sections.editDialog.description")}</DialogDescription>
      </DialogHeader>
      {section.origin === "imported" && (
        <p role="note" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
          {t("sections.editDialog.importedNotePrefix")} <strong>{t("sections.editDialog.importedNoteBold")}</strong>
          {t("sections.editDialog.importedNoteSuffix")}
        </p>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="edit-name">{t("sections.create.name")}</Label>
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
        <Label htmlFor="edit-code">{t("sections.create.code")}</Label>
        <Input
          id="edit-code"
          value={code}
          maxLength={6}
          disabled={codeLocked}
          className="font-mono uppercase"
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        {codeLocked && (
          <p className="text-xs text-muted-foreground">{t("sections.editDialog.codeLocked")}</p>
        )}
      </div>
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>{t("sections.create.cancel")}</DialogClose>
        <Button type="submit" busy={pending} disabled={pending || validateSectionTitle(name) != null}>
          {pending ? t("sections.editDialog.saving") : t("sections.editDialog.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
