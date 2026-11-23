"use client";

import { useCallback, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { TEMPLATE_CODES, type TemplateCode } from "@/lib/templates/listing-template";

const SYNC_MIN_HEIGHT = 200;

/**
 * Iki (veya daha fazla) kutuyu ayni yukseklikte tutar: kutulardan biri
 * tutamaktan surukleyerek boyutlandirilinca digerleri de ayni yukseklige gelir.
 * Donen `syncRef` her kutuya ref olarak, `height` ise style.height olarak verilir.
 */
export function useSyncedHeight(initial = 480) {
  const [height, setHeight] = useState(initial);
  const syncRef = useCallback((el: HTMLElement | null) => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const h = Math.round(el.getBoundingClientRect().height);
      // Gizli sekmede (display:none) yukseklik 0 olur; yok say.
      if (h <= 0) return;
      const next = Math.max(SYNC_MIN_HEIGHT, h);
      setHeight((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { height, syncRef };
}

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
  const t = useT();
  const codes = TEMPLATE_CODES.filter((c) => !exclude.includes(c.code));
  return (
    <div className="flex flex-wrap gap-1.5" data-testid={`template-chips-${targetId}`}>
      {codes.map((c) => (
        <button
          key={c.code}
          type="button"
          title={t("tplHelp.hint", { description: t(`tplHelp.code.${c.code}`), example: c.example })}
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
  height,
  boxRef,
}: {
  label: string;
  text: string;
  errors?: string[];
  warnings?: string[];
  testId?: string;
  /** Yan yana yerleşimde uzun metin için daha yüksek alan */
  tall?: boolean;
  /** Verilirse kutu bu sabit yükseklikte olur, alttan boyutlandırılabilir (useSyncedHeight ile) */
  height?: number;
  boxRef?: (el: HTMLDivElement | null) => void;
}) {
  const fixed = height !== undefined;
  return (
    <div
      ref={boxRef}
      className={`space-y-1.5 rounded-lg border bg-muted/40 p-3 ${fixed ? "flex resize-y flex-col overflow-hidden" : ""}`}
      style={fixed ? { height } : undefined}
      data-testid={testId}
    >
      <p className="shrink-0 text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={`${fixed ? "min-h-0 flex-1" : tall ? "max-h-[36rem]" : "max-h-48"} overflow-auto whitespace-pre-wrap break-words text-sm`}
      >
        {text || "—"}
      </p>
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
