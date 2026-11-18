"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteRowAction } from "../actions";

export function DeleteRowButton({
  model,
  id,
  redirectTo,
}: {
  model: string;
  id: string;
  redirectTo?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="destructive"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Sil
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kaydı sil</DialogTitle>
            <DialogDescription>
              <span className="font-mono">{model}</span> tablosundan{" "}
              <span className="font-mono break-all">{id}</span> kimlikli kayıt
              silinecek. Şemadaki cascade kuralları bağlı kayıtları da
              etkileyebilir. Bu işlem geri alınamaz.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Vazgeç
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await deleteRowAction(model, id);
                  if (r?.error) {
                    setError(r.error);
                    return;
                  }
                  setOpen(false);
                  if (redirectTo) router.push(redirectTo);
                  else router.refresh();
                })
              }
            >
              {pending ? "Siliniyor…" : "Evet, sil"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
