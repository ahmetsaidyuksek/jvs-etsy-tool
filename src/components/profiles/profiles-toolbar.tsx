"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, FileSpreadsheet, Plus, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ProfileImportDialog } from "./profile-import-dialog";

export function ProfilesToolbar() {
  const [importOpen, setImportOpen] = useState(false);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <a href="/api/profiles/template" download className={buttonVariants({ variant: "ghost" })}>
          <FileSpreadsheet /> Şablonu indir
        </a>
        <a href="/api/profiles/export" download className={buttonVariants({ variant: "outline" })}>
          <Download /> Excel&apos;e Aktar
        </a>
        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <Upload /> İçe Aktar (XLSX/CSV)
        </Button>
        <Link href="/profiles/new" className={buttonVariants()}>
          <Plus /> Yeni Profil
        </Link>
      </div>
      <ProfileImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </>
  );
}
