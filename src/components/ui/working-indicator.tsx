"use client";

import { useT } from "@/lib/i18n/client";
import { useGlobalPending } from "@/lib/ux/pending";

/** A non-blocking indeterminate indicator, shown only during real work. */
export function WorkingIndicator() {
  const pending = useGlobalPending();
  const t = useT();
  return (
    <>
      <div className="ux-progress print:hidden" data-active={pending} aria-hidden="true"><span /></div>
      <div role="status" className="sr-only">{pending ? t("ux.working") : ""}</div>
    </>
  );
}
