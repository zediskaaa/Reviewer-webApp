"use client";

import * as React from "react";
import {
  resolveStudyImageUrl,
  type ResolvedStudyImage,
} from "@/lib/images/storage";

/**
 * Resolves a private user-owned R2 / IndexedDB study image by asset UUID.
 * Returns null immediately when `imageId` is null/empty without causing stale flashes.
 */
export function useResolvedStudyImage(
  userId: string,
  imageId: string | null | undefined
): ResolvedStudyImage | null {
  const key = userId && imageId ? `${userId}:${imageId}` : "";
  const [state, setState] = React.useState<{
    key: string;
    resolved: ResolvedStudyImage | null;
  }>({ key: "", resolved: null });

  React.useEffect(() => {
    if (!userId || !imageId) return;
    let cancelled = false;
    void resolveStudyImageUrl(userId, imageId).then((res) => {
      if (!cancelled) {
        setState({ key: `${userId}:${imageId}`, resolved: res });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, imageId]);

  if (!key) return null;
  return state.key === key ? state.resolved : null;
}
