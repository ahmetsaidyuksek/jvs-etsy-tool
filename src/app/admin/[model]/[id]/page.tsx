import { getT } from "@/lib/i18n/server";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { getModel, getRow } from "@/lib/admin/data";
import { isAdminAuthed } from "@/lib/admin/guard";
import {
  displayValue,
  initialFormValue,
  inputKindFor,
  isSensitiveField,
} from "@/lib/admin/fields";
import { DeleteRowButton } from "../../_components/delete-button";
import { EditForm, type FormFieldSpec } from "../../_components/edit-form";

type Props = { params: Promise<{ model: string; id: string }> };

async function EditBody({ params }: Props) {
  await connection(); const { t } = await getT();
  if (!(await isAdminAuthed())) redirect("/admin");
  const p = await params;
  const model = await getModel(decodeURIComponent(p.model));
  if (!model || !model.pk) notFound();
  const id = decodeURIComponent(p.id);
  const row = await getRow(model, id);
  if (!row) notFound();

  const fields: FormFieldSpec[] = model.fields.map((f) => {
    const kind = inputKindFor(f);
    const sensitive = isSensitiveField(f.name, row);
    const init = initialFormValue(f, row[f.name]);
    const reason = f.isId
      ? t("admin.pk")
      : f.isUpdatedAt
        ? t("admin.updated")
        : kind === "readonly"
          ? t("admin.unsupported")
          : "";
    return {
      name: f.name,
      type: f.type,
      kind,
      required: f.isRequired,
      isNull: init.isNull,
      text: sensitive ? "" : init.text,
      sensitive,
      readonlyText: sensitive ? "••••••••" : (displayValue(row[f.name]) ?? "NULL"),
      readonlyReason: reason,
    };
  });

  const base = `/admin/${encodeURIComponent(model.name)}`;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <Link href={base} className="text-sm text-muted-foreground hover:underline">
            ← {model.name}
          </Link>
          <h1 className="text-xl font-semibold">
            <span className="font-mono">{model.name}</span> /{" "}
            <span className="font-mono break-all">{id}</span>
          </h1>
        </div>
        <DeleteRowButton model={model.name} id={id} redirectTo={base} />
      </div>
      <EditForm model={model.name} id={id} fields={fields} />
    </div>
  );
}

export default function EditPage(props: Props) {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <EditBody {...props} />
    </Suspense>
  );
}
