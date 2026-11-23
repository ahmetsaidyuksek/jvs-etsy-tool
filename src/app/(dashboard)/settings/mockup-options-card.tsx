"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  MAX_OPTIONS,
  MOCKUP_OPTION_KINDS,
  defaultMockupOptionLists,
  optionError,
  validateOptionList,
  type MockupOptionKind,
  type MockupOptionLists,
} from "@/lib/profile-media/options";
import { useT } from "@/lib/i18n/client";
import { resetMockupOptionsAction, saveMockupOptionsAction } from "./actions";

function ListEditor({
  kind,
  list,
  onChange,
  disabled,
  onError,
}: {
  kind: MockupOptionKind;
  list: string[];
  onChange: (l: string[]) => void;
  disabled: boolean;
  onError: (e: string | null) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const label = t(`st.mockup.kinds.${kind}`);

  function add() {
    const v = draft.trim();
    if (!v) return;
    const err = optionError(v, t);
    if (err) return onError(`${label}: ${err}`);
    if (list.some((x) => x.toLocaleLowerCase("tr") === v.toLocaleLowerCase("tr"))) return onError(t("opt.already", { label, v }));
    if (list.length >= MAX_OPTIONS) return onError(t("opt.maxOpts", { label, max: MAX_OPTIONS }));
    onChange([...list, v]);
    setDraft("");
    onError(null);
  }

  function move(i: number, d: -1 | 1) {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  }

  return (
    <div className="space-y-2" data-testid={`options-${kind}`}>
      <h3 className="text-sm font-semibold">{label}</h3>
      {kind === "garmentTypes" && (
        <p className="text-xs text-muted-foreground" data-testid="garment-rule-hint">
          {t("st.mockup.garmentRule")}
        </p>
      )}
      <ul className="space-y-1.5" aria-label={t("st.mockup.listAria", { label })}>
        {list.map((v, i) => (
          <li key={v} className="flex items-center gap-1.5 rounded-md border px-2 py-1">
            <span className="flex-1 truncate text-sm">{v}</span>
            <Button type="button" size="icon-xs" variant="outline" aria-label={t("st.mockup.up", { value: v })} disabled={i === 0 || disabled} onClick={() => move(i, -1)}>
              <ArrowUp />
            </Button>
            <Button type="button" size="icon-xs" variant="outline" aria-label={t("st.mockup.down", { value: v })} disabled={i === list.length - 1 || disabled} onClick={() => move(i, 1)}>
              <ArrowDown />
            </Button>
            <Button type="button" size="icon-xs" variant="outline" className="text-destructive" aria-label={t("st.mockup.remove", { value: v })} disabled={disabled} onClick={() => onChange(list.filter((_, k) => k !== i))}>
              <X />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Input
          value={draft}
          maxLength={40}
          placeholder={t("st.mockup.newOption")}
          aria-label={t("st.mockup.newAria", { label })}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="outline" onClick={add} disabled={disabled || !draft.trim()}>
          <Plus /> {t("st.mockup.add")}
        </Button>
      </div>
    </div>
  );
}

export function MockupOptionsCard({ initial }: { initial: MockupOptionLists }) {
  const t = useT();
  const [lists, setLists] = useState<MockupOptionLists>(initial);
  const [saved, setSaved] = useState<MockupOptionLists>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(lists) !== JSON.stringify(saved);

  function save() {
    const out = defaultMockupOptionLists();
    for (const k of MOCKUP_OPTION_KINDS) {
      const r = validateOptionList(lists[k], t(`st.mockup.kinds.${k}`), t);
      if (!r.ok) return setError(r.error);
      out[k] = r.list;
    }
    startTransition(async () => {
      const res = await saveMockupOptionsAction(out);
      if (res.ok) {
        setSaved(out);
        setLists(out);
        setError(null);
        toast.success(t("st.mockup.saved"));
      } else toast.error(res.error);
    });
  }

  function reset() {
    startTransition(async () => {
      const res = await resetMockupOptionsAction();
      if (res.ok) {
        const d = defaultMockupOptionLists();
        setLists(d);
        setSaved(d);
        setError(null);
        toast.success(t("st.mockup.resetDone"));
      } else toast.error(res.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("st.mockup.title")}</CardTitle>
        <CardDescription>{t("st.mockup.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {MOCKUP_OPTION_KINDS.map((k) => (
            <ListEditor key={k} kind={k} list={lists[k]} disabled={pending} onError={setError} onChange={(l) => setLists((s) => ({ ...s, [k]: l }))} />
          ))}
        </div>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={pending || !dirty}>
            <Save /> {pending ? t("st.saving") : t("st.save")}
          </Button>
          <Button variant="outline" onClick={reset} disabled={pending}>
            <RotateCcw /> {t("st.resetDefault")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
