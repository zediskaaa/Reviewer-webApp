"use client";

import * as React from "react";
import {
  listOutbox,
  onOutboxChangeElsewhere,
  OUTBOX_EVENT,
  type OutboxOp,
} from "@/lib/offline/outbox";

export interface OutboxSummary {
  ops: OutboxOp[];
  pending: number;
  needsReview: number;
}

const EMPTY: OutboxSummary = { ops: [], pending: 0, needsReview: 0 };

/** Live view of this user's offline edits that have not reached the server. */
export function useOutbox(userId: string | null | undefined): OutboxSummary {
  const [summary, setSummary] = React.useState<OutboxSummary>(EMPTY);

  React.useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const load = () => {
      void listOutbox(userId).then((ops) => {
        if (cancelled) return;
        setSummary({
          ops,
          pending: ops.filter((op) => op.status === "pending").length,
          needsReview: ops.filter((op) => op.status !== "pending").length,
        });
      });
    };
    load();
    window.addEventListener(OUTBOX_EVENT, load);
    const stopListening = onOutboxChangeElsewhere(load);
    return () => {
      cancelled = true;
      window.removeEventListener(OUTBOX_EVENT, load);
      stopListening();
    };
  }, [userId]);

  return userId ? summary : EMPTY;
}
