"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ListPlus, Loader2 } from "lucide-react";
import { createColorAction, createColorsBulkAction } from "@/app/(dashboard)/mockup-templates/actions";
import { ColorsPanel } from "@/components/mockup-library/colors-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { parseColorLines } from "@/lib/mockup-library/bulk-colors";
import { colorKey, type ColorProfileOption, type LibraryState, type Shade } from "@/lib/mockup-library/types";
import { useT } from "@/lib/i18n/client";

/** Toplu ekle: satir basina "Ad, #hex, light/dark"; onizleme (yeni / zaten var / gecersiz) sonra ekle. */
function BulkAddDialog({ open, onOpenChange, existing, onState }: { open: boolean; onOpenChange: (o: boolean) => void; existing: string[]; onState: (s: LibraryState) => void }) {
  const t = useT();
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const parsed = useMemo(() => parseColorLines(text), [text]);
  const taken = useMemo(() => new Set(existing.map(colorKey)), [existing]);
  const fresh = parsed.rows.filter((r) => !taken.has(colorKey(r.name)));
  const already = parsed.rows.length - fresh.length + parsed.duplicates.length;

  function add() {
    start(async () => {
      const r = await createColorsBulkAction(text);
      if (!r.ok) return void toast.error(r.error);
      onState(r.data.state);
      toast.success(t("colorsPage.bulk.done", { added: r.data.added.length, skipped: r.data.existing.length }));
      if (r.data.overLimit.length) toast.warning(t("colorsPage.bulk.overLimit", { count: r.data.overLimit.length }));
      setText("");
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("colorsPage.bulk.title")}</DialogTitle>
          <DialogDescription>{t("colorsPage.bulk.hint")}</DialogDescription>
        </DialogHeader>
        <Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Banana, #F3E7A2, light\nBerry, #8A3C5C, dark\nTrue Navy"} className="font-mono text-xs" data-testid="bulk-colors-text" />
        {text.trim() && (
          <div className="space-y-2 text-sm">
            <p className="text-muted-foreground" data-testid="bulk-colors-summary">
              {t("colorsPage.bulk.summary", { fresh: fresh.length, existing: already, invalid: parsed.invalid.length })}
            </p>
            {fresh.length > 0 && (
              <ul className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {fresh.map((r) => (
                  <li key={r.name} className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs">
                    <span className="size-3 rounded-full border" style={{ background: r.hex ?? "transparent" }} />
                    {r.name}
                    <span className="text-muted-foreground">{t(r.shade === "dark" ? "colorsPage.bulk.dark" : "colorsPage.bulk.light")}</span>
                  </li>
                ))}
              </ul>
            )}
            {parsed.invalid.length > 0 && <p className="text-xs text-destructive">{t("colorsPage.bulk.invalid", { list: parsed.invalid.slice(0, 5).join(" · ") })}</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("st.drive.cancel")}
          </Button>
          <Button busy={pending} disabled={pending || fresh.length === 0} onClick={add} data-testid="bulk-colors-add">
            {pending ? <Loader2 className="animate-spin" /> : <ListPlus />} {t("colorsPage.bulk.add", { count: fresh.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Renkler (/colors): ortak renk listesini yonetir (ekle, toplu ekle, yeniden adlandir, renk kodu, ton, sirala, sil). */
export function SharedColors({ initial, profiles, scopeColorIds = null, scopeBar }: { initial: LibraryState; profiles: ColorProfileOption[]; /** Tur/marka kapsami: gosterilecek renkler (null = tumu) */ scopeColorIds?: string[] | null; scopeBar?: ReactNode }) {
  const t = useT();
  const [state, setState] = useState(initial);
  const inScope = scopeColorIds ? new Set(scopeColorIds) : null;
  // Kapsamdaki modellerin renkleri + hicbir modelde olmayanlar (yeni eklenen renk de gorunur)
  const visibleColors = inScope ? state.colors.filter((c) => inScope.has(c.id) || !initial.colors.some((x) => x.id === c.id)) : state.colors;
  const [bulkOpen, setBulkOpen] = useState(false);

  async function addColor(name: string, shade: Shade, hex?: string | null): Promise<string | null> {
    const res = await createColorAction(name, shade, hex);
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    setState(res.data);
    toast.success(t("mlib.client.colorAdded", { name }));
    return res.data.colors.find((c) => c.name.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))?.id ?? null;
  }

  return (
    <div className="space-y-5" data-testid="shared-colors">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.colors")}</h1>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setBulkOpen(true)} data-testid="bulk-colors-open">
          <ListPlus /> {t("colorsPage.bulk.open")}
        </Button>
      </div>
      {scopeBar}
      <ColorsPanel colors={visibleColors} sort={state.colorSort ?? "manual"} profiles={profiles} onState={setState} onNewColor={addColor} />
      {bulkOpen && <BulkAddDialog open onOpenChange={setBulkOpen} existing={state.colors.map((c) => c.name)} onState={setState} />}
    </div>
  );
}
