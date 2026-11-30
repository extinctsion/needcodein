"use client";

import { useActionState, type ReactNode } from "react";
import { saveSeries, type SeriesState } from "./actions";

/** A form on Dashboard › Series that shows the result of its own action next to it. */
export function SeriesForm({ children, className }: { children: ReactNode; className?: string }) {
  const [state, action, pending] = useActionState<SeriesState, FormData>(saveSeries, null);
  return (
    <form action={action} aria-busy={pending} className={className}>
      {children}
      <p
        role={state && !state.ok ? "alert" : "status"}
        className="m-0 basis-full text-sm text-muted empty:hidden"
      >
        {state?.message}
      </p>
    </form>
  );
}
