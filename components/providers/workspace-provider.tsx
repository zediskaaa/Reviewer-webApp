"use client";

import * as React from "react";
import { loadCatalog, type CatalogLoadResult } from "@/lib/cache/repository";
import { clearAllContentCache } from "@/lib/cache/indexed-db";
import { revokeAllStudyImageObjectUrls } from "@/lib/images/storage";
import { clearServiceWorkerCaches } from "@/components/pwa/pwa-runtime";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { clearOutbox, countOutbox } from "@/lib/offline/outbox";
import { forgetServerVersions } from "@/lib/offline/study-mutations";
import { useAuthSessionPersistence } from "@/hooks/use-auth-session-persistence";
import { getSoundPreferences, STUDY_STORE_EVENT } from "@/lib/storage/local-store";
import { soundEngine } from "@/lib/audio/sound-engine";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import type { LegalConsentRecord } from "@/lib/legal/policies";
import type { CatalogSnapshot } from "@/types/database";

export interface HeaderActionConfig {
  label: string;
  onClick: () => void;
}

export interface HeaderUtilityAction {
  id: string;
  ariaLabel: string;
  tooltip: string;
  icon: "insights" | "refresh";
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
  accent?: "brand" | "default";
}

interface WorkspaceAuthContextValue {
  userId: string;
  legalConsent: LegalConsentRecord | null;
  signOutClientCleanup: () => Promise<void>;
  /** Resolves false when the user keeps unsynced offline edits by not signing out. */
  confirmSignOut: () => Promise<boolean>;
}

interface CatalogDerived {
  subjectById: Map<string, CatalogSnapshot["subjects"][number]>;
  topicById: Map<string, CatalogSnapshot["topics"][number]>;
  reviewerById: Map<string, CatalogSnapshot["reviewers"][number]>;
  topicsBySubject: Map<string, CatalogSnapshot["topics"]>;
  reviewersByTopic: Map<string, CatalogSnapshot["reviewers"]>;
  questionCountByTopic: Map<string, number>;
  questionCountBySubject: Map<string, number>;
  flashcardCountByTopic: Map<string, number>;
  flashcardCountBySubject: Map<string, number>;
  reviewerCountBySubject: Map<string, number>;
}

interface CatalogContextValue extends CatalogDerived {
  userId: string;
  catalog: CatalogSnapshot | null;
  source: CatalogLoadResult["source"] | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refreshCatalog: () => Promise<void>;
}

interface HeaderActionContextValue {
  action: HeaderActionConfig | null;
  setAction: (next: HeaderActionConfig | null) => void;
  utilityActions: HeaderUtilityAction[];
  setUtilityActions: (next: HeaderUtilityAction[]) => void;
}

interface FloatingDockContextValue {
  suppressed: boolean;
  setSourceSuppressed: (id: string, active: boolean) => void;
}

const WorkspaceAuthContext =
  React.createContext<WorkspaceAuthContextValue | null>(null);
const CatalogContext = React.createContext<CatalogContextValue | null>(null);
const HeaderActionContext =
  React.createContext<HeaderActionContextValue | null>(null);
const FloatingDockContext =
  React.createContext<FloatingDockContextValue | null>(null);

export function WorkspaceProvider({
  userId,
  legalConsent = null,
  children,
}: {
  userId: string;
  legalConsent?: LegalConsentRecord | null;
  children: React.ReactNode;
}) {
  const [catalog, setCatalog] = React.useState<CatalogSnapshot | null>(null);
  const [source, setSource] = React.useState<CatalogLoadResult["source"] | null>(
    null
  );
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [headerAction, setHeaderAction] =
    React.useState<HeaderActionConfig | null>(null);
  const [headerUtilityActions, setHeaderUtilityActions] = React.useState<
    HeaderUtilityAction[]
  >([]);
  const [suppressedSources, setSuppressedSources] = React.useState<string[]>(
    []
  );

  // Keep Supabase session cookies refreshed & flushed on Android/PWA/web while signed in
  useAuthSessionPersistence(Boolean(userId));

  const setSourceSuppressed = React.useCallback(
    (id: string, active: boolean) => {
      setSuppressedSources((prev) => {
        const exists = prev.includes(id);
        if (active && !exists) return [...prev, id];
        if (!active && exists) return prev.filter((item) => item !== id);
        return prev;
      });
    },
    []
  );

  React.useEffect(() => {
    let cancelled = false;
    void loadCatalog(userId, { forceRefresh: false })
      .then((result) => {
        if (cancelled) return;
        setCatalog(result.snapshot);
        setSource(result.source);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          getFriendlyErrorMessage(
            err,
            "Unable to load your study workspace. Check your connection and try again."
          )
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const refreshCatalog = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const result = await loadCatalog(userId, { forceRefresh: true });
      setCatalog(result.snapshot);
      setSource(result.source);
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          "Unable to refresh workspace. Showing cached data if available."
        )
      );
      throw err;
    } finally {
      setRefreshing(false);
    }
  }, [userId]);

  const signOutClientCleanup = React.useCallback(async () => {
    soundEngine.stopAll();
    revokeAllStudyImageObjectUrls();
    forgetServerVersions();
    await Promise.allSettled([
      clearAllContentCache(),
      clearServiceWorkerCaches(),
      clearOutbox(userId),
    ]);
  }, [userId]);

  // Signing out deletes offline edits that never reached the server, so ask first.
  const [unsyncedPrompt, setUnsyncedPrompt] = React.useState<{
    count: number;
    resolve: (proceed: boolean) => void;
  } | null>(null);

  const confirmSignOut = React.useCallback(async () => {
    const count = await countOutbox(userId).catch(() => 0);
    if (count === 0) return true;
    return new Promise<boolean>((resolve) => setUnsyncedPrompt({ count, resolve }));
  }, [userId]);

  const settleUnsyncedPrompt = (proceed: boolean) => {
    unsyncedPrompt?.resolve(proceed);
    setUnsyncedPrompt(null);
  };

  // Synchronize user-scoped Sound & Feedback preferences + browser audio lifecycle
  React.useEffect(() => {
    const syncPrefs = () => {
      soundEngine.configure(getSoundPreferences(userId));
    };
    syncPrefs();
    const uninstallLifecycle = soundEngine.installLifecycleListeners();
    window.addEventListener(STUDY_STORE_EVENT, syncPrefs);
    window.addEventListener("storage", syncPrefs);
    return () => {
      uninstallLifecycle();
      window.removeEventListener(STUDY_STORE_EVENT, syncPrefs);
      window.removeEventListener("storage", syncPrefs);
    };
  }, [userId]);

  const derived = React.useMemo<CatalogDerived>(() => {
    const subjectById = new Map<string, CatalogSnapshot["subjects"][number]>();
    const topicById = new Map<string, CatalogSnapshot["topics"][number]>();
    const reviewerById = new Map<string, CatalogSnapshot["reviewers"][number]>();
    const topicsBySubject = new Map<string, CatalogSnapshot["topics"]>();
    const reviewersByTopic = new Map<string, CatalogSnapshot["reviewers"]>();
    const questionCountByTopic = new Map<string, number>();
    const questionCountBySubject = new Map<string, number>();
    const flashcardCountByTopic = new Map<string, number>();
    const flashcardCountBySubject = new Map<string, number>();
    const reviewerCountBySubject = new Map<string, number>();

    if (!catalog) {
      return {
        subjectById,
        topicById,
        reviewerById,
        topicsBySubject,
        reviewersByTopic,
        questionCountByTopic,
        questionCountBySubject,
        flashcardCountByTopic,
        flashcardCountBySubject,
        reviewerCountBySubject,
      };
    }

    for (const s of catalog.subjects) {
      subjectById.set(s.id, s);
      topicsBySubject.set(s.id, []);
      questionCountBySubject.set(s.id, 0);
      flashcardCountBySubject.set(s.id, 0);
      reviewerCountBySubject.set(s.id, 0);
    }

    for (const t of catalog.topics) {
      topicById.set(t.id, t);
      const list = topicsBySubject.get(t.subject_id) ?? [];
      list.push(t);
      topicsBySubject.set(t.subject_id, list);
      reviewersByTopic.set(t.id, []);
      questionCountByTopic.set(t.id, 0);
      flashcardCountByTopic.set(t.id, 0);
    }

    for (const r of catalog.reviewers) {
      reviewerById.set(r.id, r);
      const list = reviewersByTopic.get(r.topic_id) ?? [];
      list.push(r);
      reviewersByTopic.set(r.topic_id, list);
      const topic = topicById.get(r.topic_id);
      if (topic) {
        reviewerCountBySubject.set(
          topic.subject_id,
          (reviewerCountBySubject.get(topic.subject_id) ?? 0) + 1
        );
      }
    }

    for (const stat of catalog.questionStats) {
      const count = Number(stat.question_count || 0);
      const cardCount = Number(stat.flashcard_count ?? count);
      questionCountByTopic.set(stat.topic_id, count);
      flashcardCountByTopic.set(stat.topic_id, cardCount);
      const topic = topicById.get(stat.topic_id);
      if (topic) {
        questionCountBySubject.set(
          topic.subject_id,
          (questionCountBySubject.get(topic.subject_id) ?? 0) + count
        );
        flashcardCountBySubject.set(
          topic.subject_id,
          (flashcardCountBySubject.get(topic.subject_id) ?? 0) + cardCount
        );
      }
    }

    return {
      subjectById,
      topicById,
      reviewerById,
      topicsBySubject,
      reviewersByTopic,
      questionCountByTopic,
      questionCountBySubject,
      flashcardCountByTopic,
      flashcardCountBySubject,
      reviewerCountBySubject,
    };
  }, [catalog]);

  const authValue = React.useMemo(
    () => ({ userId, legalConsent, signOutClientCleanup, confirmSignOut }),
    [userId, legalConsent, signOutClientCleanup, confirmSignOut]
  );

  const catalogValue = React.useMemo<CatalogContextValue>(
    () => ({
      ...derived,
      userId,
      catalog,
      source,
      loading,
      refreshing,
      error,
      refreshCatalog,
    }),
    [derived, userId, catalog, source, loading, refreshing, error, refreshCatalog]
  );

  const headerValue = React.useMemo<HeaderActionContextValue>(
    () => ({
      action: headerAction,
      setAction: setHeaderAction,
      utilityActions: headerUtilityActions,
      setUtilityActions: setHeaderUtilityActions,
    }),
    [headerAction, headerUtilityActions]
  );

  const dockValue = React.useMemo<FloatingDockContextValue>(
    () => ({
      suppressed: suppressedSources.length > 0,
      setSourceSuppressed,
    }),
    [suppressedSources.length, setSourceSuppressed]
  );

  return (
    <WorkspaceAuthContext.Provider value={authValue}>
      <CatalogContext.Provider value={catalogValue}>
        <HeaderActionContext.Provider value={headerValue}>
          <FloatingDockContext.Provider value={dockValue}>
            {children}
            <ConfirmDialog
              open={unsyncedPrompt !== null}
              onOpenChange={(open) => {
                if (!open) settleUnsyncedPrompt(false);
              }}
              tone="warning"
              title="Sign out with unsynced edits?"
              description={
                unsyncedPrompt
                  ? `${unsyncedPrompt.count} ${unsyncedPrompt.count === 1 ? "edit you made offline hasn't" : "edits you made offline haven't"} reached your account yet. Signing out deletes ${unsyncedPrompt.count === 1 ? "it" : "them"} from this device. Connect to the internet first to keep ${unsyncedPrompt.count === 1 ? "it" : "them"}.`
                  : ""
              }
              confirmLabel="Sign out anyway"
              cancelLabel="Stay signed in"
              onConfirm={() => settleUnsyncedPrompt(true)}
            />
          </FloatingDockContext.Provider>
        </HeaderActionContext.Provider>
      </CatalogContext.Provider>
    </WorkspaceAuthContext.Provider>
  );
}

export function useWorkspaceAuth(): WorkspaceAuthContextValue {
  const ctx = React.useContext(WorkspaceAuthContext);
  if (!ctx) {
    throw new Error("useWorkspaceAuth must be used inside WorkspaceProvider");
  }
  return ctx;
}

export function useOptionalWorkspaceAuth(): WorkspaceAuthContextValue | null {
  return React.useContext(WorkspaceAuthContext);
}

export function useCatalog(): CatalogContextValue {
  const ctx = React.useContext(CatalogContext);
  if (!ctx) {
    throw new Error("useCatalog must be used inside WorkspaceProvider");
  }
  return ctx;
}

export function useHeaderActionState(): HeaderActionContextValue {
  const ctx = React.useContext(HeaderActionContext);
  if (!ctx) {
    throw new Error("useHeaderActionState must be used inside WorkspaceProvider");
  }
  return ctx;
}

/**
 * Registers a contextual creation button (e.g., "New Subject", "New Topic",
 * "New Reviewer", "Add Question") inside the top application header while the page is mounted.
 */
export function useContextualHeaderAction(
  label: string | null,
  onClick: () => void
) {
  const { setAction } = useHeaderActionState();
  const callbackRef = React.useRef(onClick);
  React.useEffect(() => {
    callbackRef.current = onClick;
  }, [onClick]);

  React.useEffect(() => {
    if (!label) {
      setAction(null);
      return;
    }
    setAction({
      label,
      onClick: () => callbackRef.current(),
    });
    return () => setAction(null);
  }, [label, setAction]);
}

/**
 * Registers contextual utility icon actions (e.g., Study Insights, Refresh workspace)
 * beside the header theme toggle while the owning view is mounted.
 */
export function useHeaderUtilityActions(actions: HeaderUtilityAction[]) {
  const { setUtilityActions } = useHeaderActionState();

  React.useEffect(() => {
    setUtilityActions(actions);
  }, [actions, setUtilityActions]);

  React.useEffect(() => {
    return () => {
      setUtilityActions([]);
    };
  }, [setUtilityActions]);
}

export function useFloatingDockState(): { suppressed: boolean } {
  const ctx = React.useContext(FloatingDockContext);
  return { suppressed: ctx?.suppressed ?? false };
}

/**
 * Hides the mobile/tablet floating navigation dock while an immersive view
 * (such as Flashcard Focus mode, an active Practice/Exam quiz, or Reviewer Focus mode)
 * is mounted and active. Automatically restores navigation when disabled or unmounted.
 */
export function useSuppressFloatingDock(suppressed: boolean) {
  const ctx = React.useContext(FloatingDockContext);
  const setSourceSuppressed = ctx?.setSourceSuppressed;
  const id = React.useId();

  React.useEffect(() => {
    if (!setSourceSuppressed) return;
    setSourceSuppressed(id, suppressed);
    return () => {
      setSourceSuppressed(id, false);
    };
  }, [setSourceSuppressed, id, suppressed]);
}
