"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, PenTool, Plus, Trash2 } from "lucide-react";
import { createTemplateAction, deleteTemplateAction } from "@/app/(dashboard)/studyo/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import type { Variant } from "@/lib/studio/prompt-core";
import type { TemplateCard } from "@/lib/studio/templates";

type PromptOption = { id: string; title: string; personal: boolean; variants: Variant[] };

/** Kisisellestirme sablonlari: liste + gorseli olan bir prompt'tan yeni sablon (yapay zeka yazi yerlesimi onerir). */
export function TemplateList({ templates, prompts, preselect }: { templates: TemplateCard[]; prompts: PromptOption[]; preselect: string | null }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const sorted = [...prompts].sort((a, b) => Number(b.personal) - Number(a.personal));
  const [promptId, setPromptId] = useState(preselect && prompts.some((p) => p.id === preselect) ? preselect : (sorted[0]?.id ?? ""));

  function create() {
    if (!promptId) return;
    start(async () => {
      const r = await createTemplateAction(promptId);
      if (!r.ok) return void toast.error(r.error);
      if (!r.data.aiLayout) toast.info(t("studio.tpl.noAiLayout"));
      router.push(`/studyo/sablonlar/${r.data.id}`);
    });
  }
  function remove(id: string, name: string) {
    if (!window.confirm(t("studio.tpl.confirmDelete", { name }))) return;
    start(async () => {
      await deleteTemplateAction(id);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PenTool className="size-4 text-primary" /> {t("studio.tpl.newTitle")}
          </CardTitle>
          <CardDescription>{t("studio.tpl.newHint")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-2">
          {sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("studio.tpl.noPrompts")}{" "}
              <Link href="/studyo/uret" className="text-primary underline-offset-4 hover:underline">
                {t("nav.items.generate")}
              </Link>
            </p>
          ) : (
            <>
              <SingleSelect className="w-96 max-w-full" value={promptId} onChange={setPromptId} options={sorted.map((p) => ({ value: p.id, label: `${p.personal ? "★ " : ""}${p.title} (${p.variants.length})` }))} />
              <Button onClick={create} disabled={pending || !promptId} data-testid="template-create">
                {pending ? <Loader2 className="animate-spin" /> : <Plus />} {t("studio.tpl.create")}
              </Button>
              <p className="w-full text-xs text-muted-foreground">{t("studio.tpl.starHint")}</p>
            </>
          )}
        </CardContent>
      </Card>

      {templates.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("studio.tpl.empty")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {templates.map((x) => (
            <li key={x.id} className="overflow-hidden rounded-xl border bg-card">
              <Link href={`/studyo/sablonlar/${x.id}`} className="block">
                <div className="aspect-square bg-muted">
                  {x.thumbImageId && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/studio/thumb/${x.thumbImageId}?size=300`} alt="" loading="lazy" className="size-full object-contain" />
                  )}
                </div>
                <div className="space-y-1 p-2 text-xs">
                  <p className="line-clamp-1 font-medium">{x.name}</p>
                  <div className="flex flex-wrap gap-1">
                    {x.fields.map((f) => (
                      <Badge key={f} variant="outline" className="font-mono text-[10px]">
                        {f}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Link>
              <div className="flex justify-end border-t px-1 py-0.5">
                <Button size="icon-xs" variant="ghost" className="text-destructive" aria-label={t("ctlg.delete")} disabled={pending} onClick={() => remove(x.id, x.name)}>
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
