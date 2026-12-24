"use client";

import Link from "@/components/ui/navigation-link";
import { useState } from "react";
import { Download, FileSpreadsheet, Plus, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { ProfileImportDialog } from "./profile-import-dialog";

export function ProfilesToolbar() {
  const t = useT();
  const [importOpen, setImportOpen] = useState(false);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <a href="/api/profiles/template" download className={buttonVariants({ variant: "ghost" })}>
          <FileSpreadsheet /> {t("profiles.list.downloadTemplate")}
        </a>
        <a href="/api/profiles/export" download className={buttonVariants({ variant: "outline" })}>
          <Download /> {t("profiles.list.exportExcel")}
        </a>
        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <Upload /> {t("profiles.list.import")}
        </Button>
        <Link href="/profiles/new" className={buttonVariants()}>
          <Plus /> {t("profiles.list.new")}
        </Link>
      </div>
      <ProfileImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </>
  );
}
