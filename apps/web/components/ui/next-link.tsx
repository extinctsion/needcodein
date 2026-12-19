"use client";

import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

/**
 * next/link plus a thin bar along the top of the window while a click waits on the server, so a
 * page that is not cached yet never looks frozen. Use it everywhere instead of next/link (lint enforces it).
 */
export default function Link({ children, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink {...props}>
      {children}
      <PendingBar />
    </NextLink>
  );
}

// `pending` is true only while the navigation is blocked; prefetched pages skip it (useLinkStatus docs).
function PendingBar() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden="true" className="nav-progress" /> : null;
}
