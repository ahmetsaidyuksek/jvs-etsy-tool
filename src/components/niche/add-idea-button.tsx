"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Loader2, Plus } from "lucide-react";
import { addIdeaAction } from "@/app/(dashboard)/niches/actions";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Nis etiketindeki kucuk "+": ifadeyi (sezonuyla) Fikirlere ekler. Listede olanlarda gosterilmez. */
export function AddIdeaButton({ keyword, seasonKey, className }: { keyword: string; seasonKey: string | null; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const label = t("niche.ideas.addTo", { keyword });
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={pending || done}
      onClick={() =>
        start(async () => {
          const r = await addIdeaAction(keyword, seasonKey);
          if (!r.ok) return void toast.error(r.error);
          setDone(true);
          toast.success(r.data.created ? t("niche.ideas.added", { keyword: r.data.idea.keyword }) : t("niche.ideas.already", { keyword: r.data.idea.keyword }));
          router.refresh();
        })
      }
      className={cn("inline-flex size-4 items-center justify-center rounded-full text-muted-foreground hover:bg-primary hover:text-primary-foreground disabled:opacity-60", className)}
      data-testid="add-idea"
    >
      {pending ? <Loader2 className="size-3 animate-spin" /> : done ? <Check className="size-3" /> : <Plus className="size-3" />}
    </button>
  );
}
