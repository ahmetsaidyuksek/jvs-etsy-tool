"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";

export function DriveStatus({ check, labels }: {
  check: () => Promise<boolean>;
  labels: { check: string; available: string; unavailable: string };
}) {
  const [ok, action, pending] = useActionState<boolean | null>(check, null);
  return <form action={action} className="flex flex-wrap items-center gap-3">
    <Button type="submit" disabled={pending} variant="outline">{labels.check}</Button>
    {ok !== null && !pending && <p role="status">{ok ? labels.available : labels.unavailable}</p>}
  </form>;
}
