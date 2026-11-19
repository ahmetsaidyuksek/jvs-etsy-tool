"use client";

import { useState } from "react";
import { FolderPlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VARIATION_VALUE_MAX } from "@/lib/etsy/limits";
import type { Shade } from "@/lib/variations/types";
import { cn } from "@/lib/utils";
import { FieldError, MoveButtons, splitList } from "./form-parts";
import {
  MAX_VALUES,
  addValuesTo,
  relabelRow,
  removeGroupFrom,
  removeRow,
  renameGroupIn,
  setRowShade,
  type VState,
} from "./variation-state";
import { moveGroup, moveWithinGroup, groupValues, splitValue } from "./variation-groups";

const lenOf = (s: string) => [...s].length;

export function ShadeToggle({ shade, onChange, label = "Ton" }: { shade: Shade; onChange: (s: Shade) => void; label?: string }) {
  return (
    <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label={label}>
      {(["light", "dark"] as const).map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={shade === s}
          onClick={() => onChange(s)}
          className={cn(
            "rounded-md px-2.5 py-0.5 text-xs font-medium transition-colors",
            shade === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {s === "light" ? "Açık" : "Koyu"}
        </button>
      ))}
    </div>
  );
}

/**
 * Bir varyasyonun değer düzenleyicisi: Grup (ör. Short Sleeve) → değerler (S, M, L…). Grup zorunlu değildir: grupsuz
 * varyasyon düz bir listedir. Veri düz listedir ("Short Sleeve / S"); Etsy'ye bu sırayla gider.
 */
export function VariationValuesEditor({
  variation,
  onUpdate,
  errorFor,
  idPrefix,
  placeholder,
}: {
  variation: VState;
  /** Varyasyonu işlevsel olarak günceller (kombinasyon/grup ayarları da temizlenir) */
  onUpdate: (fn: (v: VState) => VState) => void;
  /** Satır dizinine (variation.rows) göre hata */
  errorFor: (rowIndex: number) => string | undefined;
  idPrefix: string;
  placeholder: string;
}) {
  const rows = variation.rows;
  const groups = groupValues(rows);
  const buckets = groups.length > 0 ? groups : [{ group: null as string | null, rows: [] as typeof rows }];
  const hasNamedGroup = groups.some((g) => g.group !== null);
  const [quick, setQuick] = useState<Record<string, string>>({});
  const [groupDraft, setGroupDraft] = useState<Record<string, string>>({});
  const [newGroup, setNewGroup] = useState("");
  const [newGroupValues, setNewGroupValues] = useState("");
  const [addShade, setAddShade] = useState<Shade>("light");
  const [problem, setProblem] = useState<string | null>(null);
  const label = variation.name.trim() || "Varyasyon";
  const gid = (g: string | null) => (g === null ? "__none__" : g);

  /** Grubun sonuna değer(ler) ekler; hata/atlananı bildirir. Eklenebildiyse true. */
  function add(group: string | null, text: string): boolean {
    const labels = splitList(text);
    if (labels.length === 0) return false;
    const res = addValuesTo(variation, group, labels, addShade);
    setProblem(res.error);
    if (res.v === variation) return false;
    onUpdate((v) => addValuesTo(v, group, labels, addShade).v);
    return true;
  }

  function commitRename(from: string) {
    const draft = (groupDraft[from] ?? from).trim();
    setGroupDraft(({ [from]: _drop, ...rest }) => {
      void _drop;
      return rest;
    });
    if (!draft || draft === from) return;
    const res = renameGroupIn(variation, from, draft);
    setProblem(res.error);
    if (!res.error) onUpdate((v) => renameGroupIn(v, from, draft).v);
  }

  function deleteGroup(group: string | null, count: number) {
    if (count > 0 && !window.confirm(`${group ?? "Grupsuz değerler"} (${count} değer) silinsin mi?`)) return;
    onUpdate((v) => removeGroupFrom(v, group));
  }

  return (
    <div className="space-y-4">
      {!hasNamedGroup && rows.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Değerleri aşağıya yazın (virgülle ayırın). Gruplamak isterseniz &quot;Yeni grup&quot; ekleyin (ör. Short Sleeve → S, M, L);
          grup yoksa düz liste olur.
        </p>
      )}

      {buckets.map((g, gi) => {
        const id = gid(g.group);
        return (
          <div key={id} className={cn("space-y-3", hasNamedGroup && "border-l-2 border-primary/60 pl-3")} data-testid="value-group">
            {hasNamedGroup && (
              <div className="flex flex-wrap items-center gap-2">
                {g.group === null ? (
                  <span className="text-sm font-medium">Grupsuz değerler</span>
                ) : (
                  <Input
                    aria-label="Grup adı"
                    className="h-8 max-w-56 font-medium"
                    value={groupDraft[g.group] ?? g.group}
                    onChange={(e) => setGroupDraft((d) => ({ ...d, [g.group as string]: e.target.value }))}
                    onBlur={() => commitRename(g.group as string)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitRename(g.group as string);
                      }
                    }}
                  />
                )}
                <span className="text-xs tabular-nums text-muted-foreground">{g.rows.length} değer</span>
                <div className="ml-auto flex">
                  <MoveButtons
                    index={gi}
                    count={groups.length}
                    onMove={(a, b) => onUpdate((v) => ({ ...v, rows: moveGroup(v.rows, a, b) }))}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={g.group ? `${g.group} grubunu sil` : "Grupsuz değerleri sil"}
                    onClick={() => deleteGroup(g.group, g.rows.length)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {g.rows.map((r, ri) => {
                const short = splitValue(r.value).label;
                const full = r.value.trim();
                const tooLong = lenOf(full) > VARIATION_VALUE_MAX;
                const err = errorFor(rows.indexOf(r));
                return (
                  <div key={r.key} className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        aria-label={`${label} değeri`}
                        className="h-8 min-w-24 max-w-48 flex-1"
                        value={short}
                        aria-invalid={err || tooLong ? true : undefined}
                        onChange={(e) => onUpdate((v) => relabelRow(v, r.key, e.target.value))}
                      />
                      {variation.isColor && (
                        <ShadeToggle shade={r.shade} onChange={(s) => onUpdate((v) => setRowShade(v, r.key, s))} label={`${short || "Renk"} tonu`} />
                      )}
                      {(g.group !== null || tooLong) && (
                        <span className={cn("min-w-0 truncate text-xs tabular-nums", tooLong ? "text-destructive" : "text-muted-foreground")}>
                          Etsy: {full || "—"} ({lenOf(full)}/{VARIATION_VALUE_MAX})
                        </span>
                      )}
                      <div className="ml-auto flex">
                        <MoveButtons
                          index={ri}
                          count={g.rows.length}
                          onMove={(a, b) => onUpdate((v) => ({ ...v, rows: moveWithinGroup(v.rows, g.group, a, b) }))}
                        />
                        <Button type="button" variant="ghost" size="icon-sm" aria-label="Değeri kaldır" onClick={() => onUpdate((v) => removeRow(v, r.key))}>
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                    <FieldError message={err} />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label={`${g.group ?? "Grupsuz"} için değer ekle`}
                className="h-8 min-w-40 max-w-md flex-1"
                placeholder={placeholder}
                value={quick[id] ?? ""}
                onChange={(e) => setQuick((q) => ({ ...q, [id]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (add(g.group, quick[id] ?? "")) setQuick((q) => ({ ...q, [id]: "" }));
                  }
                }}
              />
              {variation.isColor && <ShadeToggle shade={addShade} onChange={setAddShade} label="Eklenecek ton" />}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!(quick[id] ?? "").trim()}
                onClick={() => {
                  if (add(g.group, quick[id] ?? "")) setQuick((q) => ({ ...q, [id]: "" }));
                }}
              >
                <Plus /> Değer ekle
              </Button>
            </div>
          </div>
        );
      })}

      <div className="space-y-2 rounded-lg border border-dashed p-3">
        <Label htmlFor={`${idPrefix}-newgroup`}>Yeni grup (isteğe bağlı)</Label>
        <div className="grid gap-2 sm:grid-cols-[minmax(8rem,14rem)_1fr_auto]">
          <Input id={`${idPrefix}-newgroup`} placeholder="Short Sleeve" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
          <Input
            aria-label="Yeni grubun değerleri"
            placeholder={placeholder}
            value={newGroupValues}
            onChange={(e) => setNewGroupValues(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={!newGroup.trim() || !newGroupValues.trim()}
            onClick={() => {
              const name = newGroup.trim();
              if (name.includes("/")) return setProblem("Grup adında / kullanılamaz.");
              if (groups.some((g) => g.group?.toLowerCase() === name.toLowerCase())) {
                return setProblem(`"${name}" grubu zaten var; değerleri o grubun altından ekleyin.`);
              }
              if (add(name, newGroupValues)) {
                setNewGroup("");
                setNewGroupValues("");
              }
            }}
          >
            <FolderPlus /> Grup ekle
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Etsy&apos;de her değer &quot;Grup / Değer&quot; olarak görünür; toplam en fazla {VARIATION_VALUE_MAX} karakter, parantez ( ) kullanılamaz.
        </p>
      </div>

      <FieldError message={problem ?? undefined} />

      {rows.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium tabular-nums">
            Etsy&apos;ye bu sırayla gider ({rows.length}/{MAX_VALUES}):
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">{rows.map((s) => s.value.trim()).join(" · ")}</p>
        </div>
      )}
    </div>
  );
}
