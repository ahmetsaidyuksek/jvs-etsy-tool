import { getT } from "@/lib/i18n/server";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getModel, PAGE_SIZE, queryRows, sensitiveFieldNames } from "@/lib/admin/data";
import { isAdminAuthed } from "@/lib/admin/guard";
import { displayValue, truncate } from "@/lib/admin/fields";
import { DeleteRowButton } from "../_components/delete-button";
import { SecretCell, TextCell } from "../_components/cell";

type Props = {
  params: Promise<{ model: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

async function ModelBody({ params, searchParams }: Props) {
  await connection(); const { t } = await getT();
  if (!(await isAdminAuthed())) redirect("/admin");
  const { model: modelParam } = await params;
  const sp = await searchParams;
  const model = await getModel(decodeURIComponent(modelParam));
  if (!model) notFound();

  const q = first(sp.q).slice(0, 200);
  const page = Math.max(1, Math.floor(Number(first(sp.page))) || 1);
  const sort = first(sp.sort) || null;
  const dir = first(sp.dir) === "desc" ? "desc" : "asc";
  const { total, rows } = await queryRows(model, { page, q, sort, dir });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const base = `/admin/${encodeURIComponent(model.name)}`;

  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string | number | null> = {
      q: q || null,
      sort,
      dir: sort ? dir : null,
      page: null,
      ...over,
    };
    for (const [k, v] of Object.entries(merged)) {
      if (v !== null && v !== "") p.set(k, String(v));
    }
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
            ← {t("admin.back")}
          </Link>
          <h1 className="font-mono text-xl font-semibold">{model.name}</h1>
          <p className="text-sm text-muted-foreground">
            {t("admin.foundRows", { count: total })}{q ? t("admin.searchFor", { query: q }) : ""}
            {!model.pk && " — Editing and deleting are disabled because this table has no primary key."}
          </p>
        </div>
        <form method="get" action={base} className="flex gap-2">
          {sort && <input type="hidden" name="sort" value={sort} />}
          {sort && <input type="hidden" name="dir" value={dir} />}
          <Input name="q" defaultValue={q} placeholder={t("admin.searchColumns")} className="w-64" />
          <Button type="submit" variant="outline">
            {t("admin.search")}
          </Button>
        </form>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead />
            {model.fields.map((f) => {
              const active = sort === f.name;
              const nextDir = active && dir === "asc" ? "desc" : "asc";
              return (
                <TableHead key={f.name}>
                  <Link
                    href={href({ sort: f.name, dir: nextDir })}
                    className="font-mono hover:underline"
                  >
                    {f.name}
                    {active ? (dir === "asc" ? " ↑" : " ↓") : ""}
                  </Link>
                  <div className="text-[10px] font-normal text-muted-foreground">
                    {f.type}
                    {f.isRequired ? "" : "?"}
                    {f.isId ? " · PK" : ""}
                  </div>
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={model.fields.length + 1} className="text-center text-muted-foreground">
                {t("admin.empty")}
              </TableCell>
            </TableRow>
          )}
          {rows.map((row, i) => {
            const id = model.pk ? String(row[model.pk]) : null;
            const secret = sensitiveFieldNames(model, row);
            return (
              <TableRow key={id ?? i}>
                <TableCell className="whitespace-nowrap">
                  {id !== null && (
                    <div className="flex gap-1">
                      <Button
                        size="xs"
                        variant="outline"
                        nativeButton={false}
                        render={<Link href={`${base}/${encodeURIComponent(id)}`} />}
                      >
                        {t("admin.edit")}
                      </Button>
                      <DeleteRowButton model={model.name} id={id} />
                    </div>
                  )}
                </TableCell>
                {model.fields.map((f) => {
                  const v = row[f.name];
                  if (secret.has(f.name)) {
                    return (
                      <TableCell key={f.name} className="max-w-xs align-top">
                        {id !== null ? (
                          <SecretCell
                            model={model.name}
                            id={id}
                            field={f.name}
                            isNull={v === null || v === undefined}
                          />
                        ) : (
                          <span className="font-mono text-xs">••••••••</span>
                        )}
                      </TableCell>
                    );
                  }
                  const full = displayValue(v);
                  const t = full === null ? null : truncate(full);
                  return (
                    <TableCell key={f.name} className="max-w-xs align-top">
                      <TextCell
                        text={t?.text ?? null}
                        cut={t?.cut ?? false}
                        full={t?.cut ? full : null}
                      />
                    </TableCell>
                  );
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <div className="flex items-center justify-between text-sm">
        <span>
          Page {page} of {pages}
        </span>
        <div className="flex gap-2">
          {page > 1 && (
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={href({ page: page - 1 })} />}>
              {t("admin.previous")}
            </Button>
          )}
          {page < pages && (
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={href({ page: page + 1 })} />}>
              {t("admin.next")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ModelPage(props: Props) {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <ModelBody {...props} />
    </Suspense>
  );
}
