import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { countRows, getModels } from "@/lib/admin/data";
import { isAdminAuthed } from "@/lib/admin/guard";
import { isAdminConfigured } from "@/lib/admin/session";
import { getLastBackup } from "@/lib/backup/service";
import { adminLogoutAction } from "./actions";
import { BackupNowButton } from "./_components/backup-now";
import { AdminLoginForm } from "./_components/login-form";

async function AdminBody() {
  await connection(); // ortam degiskenleri ve cerez istek aninda okunsun
  if (!isAdminConfigured()) {
    return (
      <Card className="mx-auto mt-16 w-full max-w-sm">
        <CardHeader>
          <CardTitle>Administration</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="text-sm text-destructive">
            Admin setup is incomplete. Set ADMIN_PASSWORD (at least 12 characters) and
            SESSION_SECRET (at least 32 characters).
          </p>
        </CardContent>
      </Card>
    );
  }
  if (!(await isAdminAuthed())) {
    return (
      <Card className="mx-auto mt-16 w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Admin sign-in</CardTitle>
          <CardDescription>Database manager</CardDescription>
        </CardHeader>
        <CardContent>
          <AdminLoginForm />
        </CardContent>
      </Card>
    );
  }

  const models = [...(await getModels()).values()];
  const counts = await Promise.all(models.map((m) => countRows(m)));
  const last = await getLastBackup();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Database tables</h1>
        <form action={adminLogoutAction}>
          <Button type="submit" variant="outline" size="sm">
            Sign out
          </Button>
        </form>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Backup</CardTitle>
          <CardDescription>
            The backup contains Etsy and Google tokens. Keep it private and do not share it.
            Weekly Drive backups are encrypted with SESSION_SECRET. The eight most recent backups are kept.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-start gap-3">
            {/* Dosya indirme (rota isleyicisi): istemci gezintisi degil */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/admin/backup"
              className="inline-flex h-8 items-center rounded-md border px-3 text-sm hover:bg-muted"
            >
              Download backup (JSON)
            </a>
            <BackupNowButton />
          </div>
          <p className="text-sm text-muted-foreground">
            Last Drive backup —{" "}
            {last ? (
              <span className={last.ok ? undefined : "text-destructive"}>
                {new Intl.DateTimeFormat("en-US", {
                  timeZone: "Europe/Istanbul",
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(last.at)}{" "}
                — {last.label}
              </span>
            ) : (
              "None yet"
            )}
          </p>
        </CardContent>
      </Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Table</TableHead>
            <TableHead className="text-right">Rows</TableHead>
            <TableHead className="text-right">Columns</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {models.map((m, i) => (
            <TableRow key={m.name}>
              <TableCell>
                <Link
                  href={`/admin/${encodeURIComponent(m.name)}`}
                  className="font-mono text-primary underline-offset-4 hover:underline"
                >
                  {m.name}
                </Link>
              </TableCell>
              <TableCell className="text-right">{counts[i]}</TableCell>
              <TableCell className="text-right">{m.fields.length}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="h-40" />}>
      <AdminBody />
    </Suspense>
  );
}
