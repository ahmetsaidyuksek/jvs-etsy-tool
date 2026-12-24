"use client";

import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { usePendingFeedback } from "@/lib/ux/pending";

function PendingHint() {
  const { pending } = useLinkStatus();
  usePendingFeedback(pending);
  return <span hidden aria-hidden="true" data-ux-link-pending={pending ? "true" : undefined} />;
}

/** Keeps Next Link's native behavior, prefetch, keyboard and modified-click support. */
export default function Link({ children, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink data-ux-link="" {...props}>
      {children}
      <PendingHint />
    </NextLink>
  );
}
