"use client";

import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { usePendingFeedback } from "@/lib/ux/pending";

function PendingHint() {
  const { pending } = useLinkStatus();
  usePendingFeedback(pending);
  return <span hidden aria-hidden="true" data-ux-link-pending={pending ? "true" : undefined} />;
}

/** Dynamic workspace links require a session lookup. Only prefetch when explicitly requested. */
export default function Link({ children, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink prefetch={false} data-ux-link="" {...props}>
      {children}
      <PendingHint />
    </NextLink>
  );
}
