"use client";

import * as React from "react";
import { useParams } from "next/navigation";

/** Set by public/sw.js when a detail page opens from a same-kind saved page. */
const SUBSTITUTE_META = "folionz-offline-substitute";

interface Substitute {
  /** The saved page that was used, e.g. /reviewers/<other id>. */
  template: string;
  /** The address actually opened, e.g. /reviewers/<new id>. */
  actual: string;
}

let substitute: Substitute | null | undefined;

function readSubstitute(): Substitute | null {
  if (substitute !== undefined) return substitute;
  const meta = document.querySelector<HTMLMetaElement>(`meta[name="${SUBSTITUTE_META}"]`);
  substitute = meta?.content ? { template: meta.content, actual: window.location.pathname } : null;
  return substitute;
}

const noopSubscribe = () => () => {};

function matchParams(path: string, pattern: RegExp, names: readonly string[]) {
  const match = path.match(pattern);
  if (!match) return null;
  const values: Record<string, string> = {};
  names.forEach((name, index) => {
    values[name] = decodeURIComponent(match[index + 1] ?? "");
  });
  return values;
}

/**
 * `useParams`, but correct offline for items created offline: their page has
 * no saved copy, so the service worker opens a saved page of the same kind and
 * the ids come from the real address instead. Online this is plain useParams.
 *
 * `pattern` captures the ids in the order of `names`, for example
 * /^\/reviewers\/([^/]+)$/ with ["reviewerId"].
 */
export function useRouteParams<T extends Record<string, string>>(
  pattern: RegExp,
  names: readonly (keyof T & string)[]
): T {
  const params = useParams<T>();
  // Server render and hydration use the page's own ids; the swap follows.
  const sub = React.useSyncExternalStore(noopSubscribe, readSubstitute, () => null);

  return React.useMemo(() => {
    if (!sub) return params;
    const template = matchParams(sub.template, pattern, names);
    const actual = matchParams(sub.actual, pattern, names);
    if (!template || !actual) return params;
    // Only while still on the substituted page (not after navigating away).
    const onTemplate = names.every((name) => params[name] === template[name]);
    return onTemplate ? ({ ...params, ...actual } as T) : params;
  }, [params, sub, pattern, names]);
}
