"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import { HIGHLIGHT_PRESETS } from "@/lib/rich-text/schema";
import type { ImageContextKind } from "@/lib/images/config";

export interface SavedEditorSelection {
  from: number;
  to: number;
}

export interface ActiveEditorRegistration {
  id: string;
  label: string;
  editor: Editor;
  context: ImageContextKind;
  maxImages: number;
  imageCount: number;
  enableCloze: boolean;
  enableTables: boolean;
  enableImages: boolean;
  enableFindReplace: boolean;
  uploadingInline: boolean;
  openImagePicker: () => void;
  openLinkBar: () => void;
  openClozeBar: () => void;
  toggleFindBar: () => void;
  ensureCursorVisible?: (force?: boolean) => void;
}

export interface ActiveEditorContextValue {
  activeEditor: ActiveEditorRegistration | null;
  activeEditorId: string | null;
  /** Monotonic tick bumped whenever the active Tiptap editor emits a transaction or selection change */
  transactionTick: number;
  lastHighlightColor: string;
  setLastHighlightColor: (color: string) => void;
  lastTextColor: string | null;
  setLastTextColor: (color: string | null) => void;
  activateEditor: (registration: ActiveEditorRegistration) => void;
  syncEditorRegistration: (registration: ActiveEditorRegistration) => void;
  unregisterEditor: (id: string) => void;
  deactivateEditor: (id?: string, force?: boolean) => void;
  /** Marks that a toolbar/popover/modal interaction is underway so blur won't deactivate the editor */
  markChromeInteraction: (durationMs?: number) => void;
  setChromeModalOpen: (open: boolean) => void;
  /** True while the compact More Formatting panel is open (keeps active editor alive while keyboard is dismissed) */
  overflowSheetOpen: boolean;
  setOverflowSheetOpen: (open: boolean) => void;
  /** Snapshot & restore ProseMirror selection safely across keyboard dismissal and formatting commands */
  captureSelection: (editor?: Editor | null) => SavedEditorSelection | null;
  getSavedSelection: () => SavedEditorSelection | null;
  isChromeInteracting: () => boolean;
}

const LAST_HIGHLIGHT_STORAGE_KEY = "folio:editor:last_highlight_v1";

function readInitialHighlightColor(): string {
  if (typeof window === "undefined") return HIGHLIGHT_PRESETS.yellow.color;
  try {
    const saved = window.localStorage.getItem(LAST_HIGHLIGHT_STORAGE_KEY);
    if (saved) return saved;
  } catch {
    // Ignore storage access errors
  }
  return HIGHLIGHT_PRESETS.yellow.color;
}

const ActiveEditorContext = React.createContext<ActiveEditorContextValue | null>(
  null
);

export function ActiveEditorProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [activeEditor, setActiveEditor] =
    React.useState<ActiveEditorRegistration | null>(null);
  const [transactionTick, setTransactionTick] = React.useState(0);
  const [lastHighlightColor, setLastHighlightColorState] =
    React.useState<string>(readInitialHighlightColor);
  const [lastTextColor, setLastTextColor] = React.useState<string | null>(null);
  const [overflowSheetOpen, setOverflowSheetOpenState] = React.useState(false);

  const activeEditorRef = React.useRef<ActiveEditorRegistration | null>(null);
  const chromeLockUntilRef = React.useRef<number>(0);
  const chromeModalOpenRef = React.useRef<boolean>(false);
  const overflowSheetOpenRef = React.useRef<boolean>(false);
  const savedSelectionRef = React.useRef<SavedEditorSelection | null>(null);

  React.useEffect(() => {
    activeEditorRef.current = activeEditor;
  }, [activeEditor]);

  const markChromeInteraction = React.useCallback((durationMs = 350) => {
    chromeLockUntilRef.current = Date.now() + durationMs;
  }, []);

  const setChromeModalOpen = React.useCallback((open: boolean) => {
    chromeModalOpenRef.current = open;
    if (!open) {
      chromeLockUntilRef.current = Date.now() + 250;
    }
  }, []);

  const setOverflowSheetOpen = React.useCallback((open: boolean) => {
    overflowSheetOpenRef.current = open;
    setOverflowSheetOpenState(open);
    if (!open) {
      chromeLockUntilRef.current = Date.now() + 250;
    }
  }, []);

  const captureSelection = React.useCallback(
    (editor?: Editor | null): SavedEditorSelection | null => {
      const target = editor ?? activeEditorRef.current?.editor ?? null;
      if (!target || target.isDestroyed) return savedSelectionRef.current;
      const { from, to } = target.state.selection;
      const snapshot = { from, to };
      savedSelectionRef.current = snapshot;
      return snapshot;
    },
    []
  );

  const getSavedSelection = React.useCallback(
    () => savedSelectionRef.current,
    []
  );

  const isChromeInteracting = React.useCallback(() => {
    return (
      chromeModalOpenRef.current ||
      overflowSheetOpenRef.current ||
      Date.now() < chromeLockUntilRef.current
    );
  }, []);

  const setLastHighlightColor = React.useCallback((color: string) => {
    setLastHighlightColorState(color);
    try {
      window.localStorage.setItem(LAST_HIGHLIGHT_STORAGE_KEY, color);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const activateEditor = React.useCallback(
    (registration: ActiveEditorRegistration) => {
      const prev = activeEditorRef.current;
      if (prev && prev.id !== registration.id) {
        overflowSheetOpenRef.current = false;
        setOverflowSheetOpenState(false);
      }
      activeEditorRef.current = registration;
      setActiveEditor(registration);
      if (!registration.editor.isDestroyed) {
        const { from, to } = registration.editor.state.selection;
        savedSelectionRef.current = { from, to };
      }
      setTransactionTick((t) => t + 1);
    },
    []
  );

  const syncEditorRegistration = React.useCallback(
    (registration: ActiveEditorRegistration) => {
      if (activeEditorRef.current?.id === registration.id) {
        activeEditorRef.current = registration;
      }
      setActiveEditor((prev) => {
        if (!prev || prev.id !== registration.id) return prev;
        return registration;
      });
    },
    []
  );

  const unregisterEditor = React.useCallback((id: string) => {
    if (activeEditorRef.current?.id === id) {
      activeEditorRef.current = null;
      overflowSheetOpenRef.current = false;
      setOverflowSheetOpenState(false);
      savedSelectionRef.current = null;
    }
    setActiveEditor((prev) => {
      if (prev && prev.id === id) {
        return null;
      }
      return prev;
    });
  }, []);

  const deactivateEditor = React.useCallback(
    (id?: string, force = false) => {
      if (!force && isChromeInteracting()) return;
      const current = activeEditorRef.current;
      if (current && (!id || current.id === id)) {
        activeEditorRef.current = null;
        overflowSheetOpenRef.current = false;
        setOverflowSheetOpenState(false);
        savedSelectionRef.current = null;
      }
      setActiveEditor((prev) => {
        if (!prev) return null;
        if (id && prev.id !== id) return prev;
        return null;
      });
    },
    [isChromeInteracting]
  );

  // Subscribe to Tiptap transactions & keep selection snapshot up-to-date
  const currentEditorInstance = activeEditor?.editor ?? null;
  React.useEffect(() => {
    if (!currentEditorInstance) return;
    const bump = () => {
      if (!currentEditorInstance.isDestroyed) {
        const { from, to } = currentEditorInstance.state.selection;
        savedSelectionRef.current = { from, to };
      }
      setTransactionTick((t) => t + 1);
    };
    currentEditorInstance.on("transaction", bump);
    currentEditorInstance.on("selectionUpdate", bump);
    return () => {
      currentEditorInstance.off("transaction", bump);
      currentEditorInstance.off("selectionUpdate", bump);
    };
  }, [currentEditorInstance]);

  const value = React.useMemo<ActiveEditorContextValue>(
    () => ({
      activeEditor,
      activeEditorId: activeEditor?.id ?? null,
      transactionTick,
      lastHighlightColor,
      setLastHighlightColor,
      lastTextColor,
      setLastTextColor,
      activateEditor,
      syncEditorRegistration,
      unregisterEditor,
      deactivateEditor,
      markChromeInteraction,
      setChromeModalOpen,
      overflowSheetOpen,
      setOverflowSheetOpen,
      captureSelection,
      getSavedSelection,
      isChromeInteracting,
    }),
    [
      activeEditor,
      transactionTick,
      lastHighlightColor,
      setLastHighlightColor,
      lastTextColor,
      activateEditor,
      syncEditorRegistration,
      unregisterEditor,
      deactivateEditor,
      markChromeInteraction,
      setChromeModalOpen,
      overflowSheetOpen,
      setOverflowSheetOpen,
      captureSelection,
      getSavedSelection,
      isChromeInteracting,
    ]
  );

  return (
    <ActiveEditorContext.Provider value={value}>
      {children}
    </ActiveEditorContext.Provider>
  );
}

export function useOptionalActiveEditor(): ActiveEditorContextValue | null {
  return React.useContext(ActiveEditorContext);
}

export function useActiveEditor(): ActiveEditorContextValue {
  const ctx = React.useContext(ActiveEditorContext);
  if (!ctx) {
    throw new Error("useActiveEditor must be used within ActiveEditorProvider");
  }
  return ctx;
}
