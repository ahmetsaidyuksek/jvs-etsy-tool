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
import { adminLogoutAction } from "./actions";
import { AdminLoginForm } from "./_components/login-form";

async function AdminBody() {
  await connection(); // ortam degiskenleri ve cerez istek aninda okunsun
  if (!isAdminConfigured()) {
    return (
      <Card className="mx-auto mt-16 w-full max-w-sm">
        <CardHeader>
          <CardTitle>Yönetim</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="text-sm text-destructive">
            Admin yapılandırması eksik: ADMIN_PASSWORD (en az 12 karakter) ve
            SESSION_SECRET (en az 32 karakter) ayarlanmalı.
          </p>
        </CardContent>
      </Card>
    );
  }
  if (!(await isAdminAuthed())) {
    return (
      <Card className="mx-auto mt-16 w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Yönetim girişi</CardTitle>
          <CardDescription>Veritabanı yöneticisi</CardDescription>
        </CardHeader>
        <CardContent>
          <AdminLoginForm />
        </CardContent>
      </Card>
    );
  }

  const models = [...(await getModels()).values()];
  const counts = await Promise.all(models.map((m) => countRows(m)));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Veritabanı tabloları</h1>
        <form action={adminLogoutAction}>
          <Button type="submit" variant="outline" size="sm">
            Çıkış
          </Button>
        </form>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tablo</TableHead>
            <TableHead className="text-right">Satır</TableHead>
            <TableHead className="text-right">Sütun</TableHead>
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
