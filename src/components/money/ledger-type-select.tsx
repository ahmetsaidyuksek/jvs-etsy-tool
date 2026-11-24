"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setLedgerTypeAction } from "@/app/(dashboard)/satislar/hesap/actions";
import { LEDGER_CATEGORIES } from "@/lib/ledger/classify";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";

/** Bir tur icin kategori secici: "auto" = anahtar kelime tahmini, digerleri yerel ezme. Etsy'ye hicbir sey gitmez. */
export function LedgerTypeSelect({ typeKey, value, auto }: { typeKey: string; value: string; auto: string }) {
  const t = useT();
  const router = useRouter();
  const [current, setCurrent] = useState(value);
  const [pending, start] = useTransition();
  const label = (c: string) => t(`ledger.categories.${c}` as TranslationKey);
  return (
    <select
      value={current}
      disabled={pending}
      aria-label={t("ledger.cols.category")}
      className="h-8 rounded-md border bg-background px-2 text-sm"
      onChange={(e) => {
        const next = e.target.value;
        const prev = current;
        setCurrent(next);
        start(async () => {
          const res = await setLedgerTypeAction({ key: typeKey, category: next });
          if (!res.ok) {
            setCurrent(prev);
            toast.error(res.error);
            return;
          }
          toast.success(t("ledger.typeSaved"));
          router.refresh();
        });
      }}
    >
      <option value="auto">{t("ledger.typeAuto", { category: label(auto) })}</option>
      {LEDGER_CATEGORIES.map((c) => (
        <option key={c} value={c}>
          {label(c)}
        </option>
      ))}
    </select>
  );
}
