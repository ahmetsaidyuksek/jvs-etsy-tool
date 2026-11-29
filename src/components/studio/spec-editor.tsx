"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, Layers, Lightbulb, Plus, Save, Trash2, X } from "lucide-react";
import { deleteSpecAction, saveSpecAction } from "@/app/(dashboard)/studyo/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import { PLACEHOLDER_PRESETS, autoSamples, personalizationInstructions, placeholdersOf, type SpecLite, type SpecSample } from "@/lib/studio/prompt-core";
import type { SpecDTO } from "@/lib/studio/service";
import { cn } from "@/lib/utils";

const PLACEMENTS = ["front", "back", "sleeve", "pocket", "neck"] as const;
type Draft = { id: string | null; name: string; kind: SpecLite["kind"]; parts: SpecLite["parts"]; fields: SpecLite["fields"]; promptNotes: string; instructions: string; samples: SpecSample[] };
const empty = (): Draft => ({ id: null, name: "", kind: "multi", parts: [{ placement: "front", note: "" }, { placement: "back", note: "" }], fields: [], promptNotes: "", instructions: "", samples: [] });
const fromSpec = (x: SpecDTO): Draft => ({ ...x, samples: x.samples ?? [] });

/** Coklu (on+arka+kol...) ve kisisellestirilebilir (ad, yil, ozel yazi...) tasarim tanimlari. Prompt uretimi bunlari kullanir. */
export function SpecEditor({ specs }: { specs: SpecDTO[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [d, setD] = useState<Draft>(specs[0] ? fromSpec(specs[0]) : empty());
  const autoInstructions = personalizationInstructions(d.fields);
  const phs = placeholdersOf(d.fields);
  const [sampleCount, setSampleCount] = useState(3);

  function save() {
    start(async () => {
      const r = await saveSpecAction(d.id, { name: d.name, kind: d.kind, parts: d.parts, fields: d.fields, promptNotes: d.promptNotes, instructions: d.instructions, samples: d.samples });
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("studio.spec.saved"));
      setD((p) => ({ ...p, id: r.data }));
      router.refresh();
    });
  }
  function remove() {
    if (!d.id || !window.confirm(t("studio.spec.confirmDelete", { name: d.name }))) return;
    start(async () => {
      await deleteSpecAction(d.id!);
      setD(empty());
      router.refresh();
    });
  }
  const patchPart = (i: number, p: Partial<SpecLite["parts"][number]>) => setD((x) => ({ ...x, parts: x.parts.map((y, k) => (k === i ? { ...y, ...p } : y)) }));
  const patchField = (i: number, p: Partial<SpecLite["fields"][number]>) => setD((x) => ({ ...x, fields: x.fields.map((y, k) => (k === i ? { ...y, ...p } : y)) }));

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="space-y-2">
        <Button className="w-full" variant="outline" onClick={() => setD(empty())}>
          <Plus /> {t("studio.spec.new")}
        </Button>
        {specs.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("studio.spec.empty")}</p>
        ) : (
          <nav className="flex flex-col gap-0.5">
            {specs.map((s) => (
              <button key={s.id} type="button" onClick={() => setD(fromSpec(s))} className={cn("rounded-lg px-3 py-2 text-left text-sm", d.id === s.id ? "bg-primary/10 font-medium text-primary" : "hover:bg-muted")}>
                <span className="block truncate">{s.name}</span>
                <span className="text-xs text-muted-foreground">
                  {t(`studio.spec.kind.${s.kind}`)} · {t("studio.spec.promptCount", { count: s.promptCount })}
                </span>
              </button>
            ))}
          </nav>
        )}
      </aside>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="size-4 text-primary" /> {d.id ? d.name : t("studio.spec.new")}
          </CardTitle>
          <CardDescription>{t("studio.spec.hint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
            <div className="space-y-1.5">
              <Label htmlFor="sp-name">{t("studio.spec.name")}</Label>
              <Input id="sp-name" value={d.name} maxLength={80} placeholder={t("studio.spec.namePh")} onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>{t("studio.spec.kindLabel")}</Label>
              <SingleSelect value={d.kind} onChange={(v) => setD((x) => ({ ...x, kind: v as SpecLite["kind"] }))} options={(["multi", "personal", "single"] as const).map((k) => ({ value: k, label: t(`studio.spec.kind.${k}`) }))} />
            </div>
          </div>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t("studio.spec.parts")}</h3>
              <Button size="xs" variant="outline" onClick={() => setD((x) => ({ ...x, parts: [...x.parts, { placement: "sleeve", note: "" }] }))} disabled={d.parts.length >= 8}>
                <Plus /> {t("studio.spec.addPart")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("studio.spec.partsHint")}</p>
            {d.parts.map((p, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <SingleSelect className="w-36" value={p.placement} onChange={(v) => patchPart(i, { placement: v })} options={PLACEMENTS.map((x) => ({ value: x, label: t(`studio.placement.${x}`) }))} />
                <Input className="min-w-48 flex-1" value={p.note} maxLength={200} placeholder={t("studio.spec.partNotePh")} onChange={(e) => patchPart(i, { note: e.target.value })} />
                <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.delete")} onClick={() => setD((x) => ({ ...x, parts: x.parts.filter((_, k) => k !== i) }))}>
                  <X />
                </Button>
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t("studio.spec.fields")}</h3>
              <Button size="xs" variant="outline" onClick={() => setD((x) => ({ ...x, fields: [...x.fields, { label: "", example: "", maxChars: 20, required: true }] }))} disabled={d.fields.length >= 10}>
                <Plus /> {t("studio.spec.addField")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("studio.spec.fieldsHint")}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">{t("studio.spec.presets")}</span>
              {PLACEHOLDER_PRESETS.filter((pr) => !phs.includes(pr.placeholder)).map((pr) => (
                <button
                  key={pr.placeholder}
                  type="button"
                  disabled={d.fields.length >= 10}
                  onClick={() => setD((x) => ({ ...x, kind: "personal", fields: [...x.fields, { label: pr.label, example: pr.example, maxChars: pr.maxChars, required: true, placeholder: pr.placeholder }] }))}
                  className="rounded-full border px-2.5 py-0.5 font-mono text-xs hover:bg-muted"
                >
                  + {pr.placeholder}
                </button>
              ))}
            </div>
            {d.fields.map((f, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <Input className="w-36 font-mono uppercase" value={f.placeholder ?? phs[i]} maxLength={24} aria-label={t("studio.spec.placeholder")} title={t("studio.spec.placeholderHint")} onChange={(e) => patchField(i, { placeholder: e.target.value.toUpperCase() })} />
                <Input className="w-36" value={f.label} maxLength={40} placeholder={t("studio.spec.fieldLabel")} onChange={(e) => patchField(i, { label: e.target.value })} />
                <Input className="w-40" value={f.example} maxLength={60} placeholder={t("studio.spec.fieldExample")} onChange={(e) => patchField(i, { example: e.target.value })} />
                <Input className="w-24" type="number" min={1} max={256} value={f.maxChars} aria-label={t("studio.spec.fieldMax")} onChange={(e) => patchField(i, { maxChars: Number(e.target.value) || 1 })} />
                <label className="flex items-center gap-1.5 text-xs">
                  <Checkbox checked={f.required} onCheckedChange={(v) => patchField(i, { required: v === true })} /> {t("studio.spec.required")}
                </label>
                <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.delete")} onClick={() => setD((x) => ({ ...x, fields: x.fields.filter((_, k) => k !== i) }))}>
                  <X />
                </Button>
              </div>
            ))}
          </section>

          {d.fields.length > 0 && (
            <section className="space-y-2" data-testid="spec-samples">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t("studio.spec.samples")}</h3>
                <div className="flex items-center gap-1.5">
                  <Input className="h-7 w-16" type="number" min={1} max={10} value={sampleCount} aria-label={t("studio.spec.sampleCount")} onChange={(e) => setSampleCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} />
                  <Button size="xs" variant="outline" onClick={() => setD((x) => ({ ...x, samples: autoSamples(x.fields, sampleCount) }))}>
                    {t("studio.spec.autoSamples")}
                  </Button>
                  <Button size="xs" variant="outline" disabled={d.samples.length >= 10} onClick={() => setD((x) => ({ ...x, samples: [...x.samples, Object.fromEntries(phs.map((ph) => [ph, ""]))] }))}>
                    <Plus /> {t("studio.spec.addSample")}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t("studio.spec.samplesHint", { placeholders: phs.join(", ") })}</p>
              {d.samples.length > 0 && (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="px-2 py-1.5 text-left text-xs font-medium">#</th>
                        {phs.map((ph) => (
                          <th key={ph} className="px-2 py-1.5 text-left font-mono text-xs font-medium">
                            {ph}
                          </th>
                        ))}
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {d.samples.map((smp, si) => (
                        <tr key={si} className="border-b last:border-0">
                          <td className="px-2 text-xs text-muted-foreground">{si + 1}</td>
                          {phs.map((ph, fi) => (
                            <td key={ph} className="px-1 py-1">
                              <Input
                                className="h-7"
                                value={smp[ph] ?? ""}
                                maxLength={d.fields[fi]?.maxChars ?? 80}
                                onChange={(e) => setD((x) => ({ ...x, samples: x.samples.map((y, k) => (k === si ? { ...y, [ph]: e.target.value } : y)) }))}
                              />
                            </td>
                          ))}
                          <td className="px-1">
                            <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.delete")} onClick={() => setD((x) => ({ ...x, samples: x.samples.filter((_, k) => k !== si) }))}>
                              <X />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-muted-foreground">{t("studio.spec.samplesCost", { count: d.samples.length })}</p>
            </section>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="sp-notes2">{t("studio.spec.promptNotes")}</Label>
            <Textarea id="sp-notes2" rows={3} value={d.promptNotes} maxLength={1000} placeholder={t("studio.spec.promptNotesPh")} onChange={(e) => setD((x) => ({ ...x, promptNotes: e.target.value }))} />
          </div>

          {d.fields.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="sp-ins">{t("studio.spec.instructions")}</Label>
              <Textarea id="sp-ins" rows={4} value={d.instructions || autoInstructions} maxLength={1024} onChange={(e) => setD((x) => ({ ...x, instructions: e.target.value }))} />
              <div className="flex gap-2">
                <Button size="xs" variant="ghost" onClick={() => setD((x) => ({ ...x, instructions: "" }))}>
                  {t("studio.spec.autoInstructions")}
                </Button>
                <Button size="xs" variant="ghost" onClick={() => void navigator.clipboard?.writeText(d.instructions || autoInstructions).then(() => toast.success(t("studio.spec.copied")))}>
                  <Copy /> {t("studio.spec.copy")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("studio.spec.instructionsHint")}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button onClick={save} disabled={pending || !d.name.trim()}>
              <Save /> {t("ctlg.model.save")}
            </Button>
            {d.id && (
              <>
                <Link href={`/studyo/prompt?spec=${d.id}`} className={buttonVariants({ variant: "outline" })}>
                  <Lightbulb /> {t("studio.spec.toPrompts")}
                </Link>
                <Button variant="ghost" className="ml-auto text-destructive" disabled={pending} onClick={remove}>
                  <Trash2 /> {t("ctlg.delete")}
                </Button>
              </>
            )}
            {d.kind === "personal" && d.fields.length === 0 && <Badge variant="outline">{t("studio.spec.needFields")}</Badge>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
