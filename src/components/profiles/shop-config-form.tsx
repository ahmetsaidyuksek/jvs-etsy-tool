"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export function ShopConfigForm({ action, children, className }: {
  action: (form: FormData) => Promise<void>;
  children: ReactNode;
  className: string;
}) {
  const router = useRouter();
  const [saving, startTransition] = useTransition();
  const [error, setError] = useState("");
  return (
    <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setError("");
      startTransition(async () => {
        try {
          await action(data);
          toast.success("Shop settings saved.");
          router.refresh();
        } catch {
          setError("Could not save shop settings. Check the amounts, tags and policy IDs, and confirm the selected shop.");
        }
      });
    }}>
      <fieldset className={className} disabled={saving}>{children}</fieldset>
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
    </form>
  );
}
