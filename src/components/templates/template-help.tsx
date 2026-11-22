"use client";

import { TEMPLATE_CODES, type TemplateCode } from "@/lib/templates/listing-template";

/** Hedef alanin (input/textarea) imlec konumuna kodu ekler. */
function insertAtCursor(targetId: string, current: string, code: string, onChange: (next: string) => void) {
  const el = document.getElementById(targetId) as HTMLInputElement | HTMLTextAreaElement | null;
  const start = el?.selectionStart ?? current.length;
  const end = el?.selectionEnd ?? current.length;
  const token = `{${code}}`;
  onChange(current.slice(0, start) + token + current.slice(end));
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    const pos = start + token.length;
    el.setSelectionRange(pos, pos);
  });
}

/** Tiklanabilir sablon kodu cipleri; kod imlecin oldugu yere eklenir. */
export function TemplateCodeChips({
  targetId,
  value,
  onChange,
  exclude = [],
}: {
  targetId: string;
  value: string;
  onChange: (next: string) => void;
  exclude?: TemplateCode[];
}) {
  const codes = TEMPLATE_CODES.filter((c) => !exclude.includes(c.code));
  return (
    <div className="flex flex-wrap gap-1.5" data-testid={`template-chips-${targetId}`}>
      {codes.map((c) => (
        <button
          key={c.code}
          type="button"
          title={`${c.description} — örn. ${c.example}`}
          onClick={() => insertAtCursor(targetId, value, c.code, onChange)}
          className="rounded-md border bg-muted/50 px-2 py-0.5 font-mono text-xs hover:bg-muted"
        >
          {`{${c.code}}`}
        </button>
      ))}
    </div>
  );
}

/** Cozulmus metin onizlemesi; bilinmeyen kod/hata/uyarilar satir ici gosterilir. */
export function TemplatePreview({
  label,
  text,
  errors = [],
  warnings = [],
  testId,
  tall = false,
}: {
  label: string;
  text: string;
  errors?: string[];
  warnings?: string[];
  testId?: string;
  /** Yan yana yerleşimde uzun metin için daha yüksek alan */
  tall?: boolean;
}) {
  return (
    <div className="space-y-1.5 rounded-lg border bg-muted/40 p-3" data-testid={testId}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={`${tall ? "max-h-[36rem]" : "max-h-48"} overflow-auto whitespace-pre-wrap break-words text-sm`}>{text || "—"}</p>
      {errors.map((e) => (
        <p key={e} className="text-xs text-destructive">
          {e}
        </p>
      ))}
      {warnings.map((w) => (
        <p key={w} className="text-xs text-amber-700 dark:text-amber-400">
          {w}
        </p>
      ))}
    </div>
  );
}
