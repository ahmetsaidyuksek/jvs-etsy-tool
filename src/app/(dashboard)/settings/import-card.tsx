"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import { importListingsAction } from "./actions";

export function ImportCard({ disabled }: { disabled: boolean }) {
  const t = useT();
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const res = await importListingsAction();
      if (res.ok && res.data) {
        toast.success(t("st.imp.done", { created: res.data.created, updated: res.data.updated, status: res.data.appStatusUpdated, missing: res.data.missing }));
      } else if (!res.ok) {
        toast.error(res.error);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("st.imp.title")}</CardTitle>
        <CardDescription>{t("st.imp.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={run} disabled={pending || disabled}>
          <Download /> {pending ? t("st.imp.running") : t("st.imp.run")}
        </Button>
        {disabled && <p className="mt-2 text-sm text-muted-foreground">{t("st.imp.connectFirst")}</p>}
      </CardContent>
    </Card>
  );
}
