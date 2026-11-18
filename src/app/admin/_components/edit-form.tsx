"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { revealValueAction, updateRowAction } from "../actions";
import type { InputKind } from "@/lib/admin/fields";

export type FormFieldSpec = {
  name: string;
  type: string;
  kind: InputKind;
  required: boolean;
  isNull: boolean;
  /** Maskeli alanlarda bos: deger "göster" ile ayri istenir. */
  text: string;
  sensitive: boolean;
  /** readonly alanlar icin gosterim metni ve nedeni */
  readonlyText: string;
  readonlyReason: string;
};

function FieldRow({
  model,
  id,
  spec,
}: {
  model: string;
  id: string;
  spec: FormFieldSpec;
}) {
  const [isNull, setIsNull] = useState(spec.isNull);
  const [value, setValue] = useState(spec.text);
  const [checked, setChecked] = useState(spec.text === "true");
  const [revealed, setRevealed] = useState(!spec.sensitive);
  const [revealErr, setRevealErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const control = (() => {
    if (spec.kind === "readonly") {
      return (
        <div className="rounded-md bg-muted px-2.5 py-1.5 font-mono text-xs break-all">
          {spec.readonlyText}
        </div>
      );
    }
    if (spec.sensitive && !revealed) {
      return (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-mono">••••••••</span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await revealValueAction(model, id, spec.name);
                if (r.error) setRevealErr(r.error);
                else {
                  setValue(r.value ?? "");
                  setRevealed(true);
                }
              })
            }
          >
            göster
          </Button>
          <span className="text-xs text-muted-foreground">
            (gösterilmezse bu alan değişmez)
          </span>
          {revealErr && (
            <span className="text-xs text-destructive">{revealErr}</span>
          )}
        </div>
      );
    }
    const name = `f:${spec.name}`;
    switch (spec.kind) {
      case "checkbox":
        return (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="hidden"
              name={name}
              value={checked && !isNull ? "true" : "false"}
            />
            <input
              type="checkbox"
              checked={checked && !isNull}
              disabled={isNull}
              onChange={(e) => setChecked(e.target.checked)}
              className="size-4"
            />
            {checked && !isNull ? "true" : "false"}
          </label>
        );
      case "number":
        return (
          <Input
            name={name}
            type="number"
            step={spec.type === "Float" ? "any" : "1"}
            value={value}
            disabled={isNull}
            onChange={(e) => setValue(e.target.value)}
          />
        );
      case "datetime":
        return (
          <Input
            name={name}
            type="datetime-local"
            step="1"
            value={value}
            disabled={isNull}
            onChange={(e) => setValue(e.target.value)}
          />
        );
      case "json":
        return (
          <Textarea
            name={name}
            className="min-h-32 font-mono text-xs"
            value={value}
            disabled={isNull}
            onChange={(e) => setValue(e.target.value)}
          />
        );
      default: {
        const long = value.length > 80 || value.includes("\n");
        return long ? (
          <Textarea
            name={name}
            className="min-h-32 font-mono text-xs"
            value={value}
            disabled={isNull}
            onChange={(e) => setValue(e.target.value)}
          />
        ) : (
          <Input
            name={name}
            value={value}
            disabled={isNull}
            onChange={(e) => setValue(e.target.value)}
          />
        );
      }
    }
  })();

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="font-mono text-xs">
          {spec.name}{" "}
          <span className="text-muted-foreground">
            {spec.type}
            {spec.required ? "" : "?"}
            {spec.kind === "datetime" ? " (UTC)" : ""}
          </span>
        </Label>
        {spec.kind !== "readonly" &&
          !spec.required &&
          (revealed || !spec.sensitive) && (
            <label className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                name={`n:${spec.name}`}
                checked={isNull}
                onChange={(e) => setIsNull(e.target.checked)}
              />
              NULL
            </label>
          )}
      </div>
      {control}
      {spec.kind === "readonly" && spec.readonlyReason && (
        <p className="text-xs text-muted-foreground">{spec.readonlyReason}</p>
      )}
    </div>
  );
}

export function EditForm({
  model,
  id,
  fields,
}: {
  model: string;
  id: string;
  fields: FormFieldSpec[];
}) {
  const [state, action, pending] = useActionState(
    updateRowAction.bind(null, model, id),
    undefined,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <form
      id="admin-edit-form"
      action={(fd) => {
        setConfirmOpen(false);
        action(fd);
      }}
      className="space-y-4"
    >
      {fields.map((f) => (
        <FieldRow key={f.name} model={model} id={id} spec={f} />
      ))}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state?.ok && <p className="text-sm text-green-600">{state.ok}</p>}
      <Button
        type="button"
        onClick={() => setConfirmOpen(true)}
        disabled={pending}
      >
        {pending ? "Kaydediliyor…" : "Kaydet"}
      </Button>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Değişiklikleri kaydet</DialogTitle>
            <DialogDescription>
              <span className="font-mono">{model}</span> /{" "}
              <span className="font-mono break-all">{id}</span> kaydı doğrudan
              veritabanında güncellenecek.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
            >
              Vazgeç
            </Button>
            <Button type="submit" form="admin-edit-form">
              Onayla ve kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
