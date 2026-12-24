"use client";
import { useT } from "@/lib/i18n/client";

import { useState, useTransition } from "react";
import { revealValueAction } from "../actions";
import { MASK } from "@/lib/admin/fields";

/** Truncates long text and displays null values separately. */
export function TextCell({
  text,
  cut,
  full,
}: {
  text: string | null;
  cut: boolean;
  full: string | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (text === null) {
    return <span className="text-muted-foreground italic">NULL</span>;
  }
  return (
    <span className="font-mono text-xs break-all whitespace-pre-wrap">
      {open && full !== null ? full : text}
      {cut && (
        <button
          type="button"
          className="ml-1 text-primary underline"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t("admin.showLess") : t("admin.showMore")}
        </button>
      )}
    </span>
  );
}

/** Maskeli hucre: deger yalnizca acik "göster" tiklamasiyla sunucudan istenir. */
export function SecretCell({
  model,
  id,
  field,
  isNull,
}: {
  model: string;
  id: string;
  field: string;
  isNull: boolean;
}) {
  const t = useT();
  const [value, setValue] = useState<string | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (isNull) {
    return <span className="text-muted-foreground italic">NULL</span>;
  }
  if (value !== undefined) {
    return (
      <span className="font-mono text-xs break-all">
        {value ?? "NULL"}{" "}
        <button
          type="button"
          className="text-primary underline"
          onClick={() => setValue(undefined)}
        >
          {t("admin.hide")}
        </button>
      </span>
    );
  }
  return (
    <span className="font-mono text-xs">
      {MASK}{" "}
      <button
        type="button"
        className="text-primary underline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await revealValueAction(model, id, field);
            if (r.error) setErr(r.error);
            else setValue(r.value);
          })
        }
      >
        {t("admin.show")}
      </button>
      {err && <span className="ml-1 text-destructive">{err}</span>}
    </span>
  );
}
