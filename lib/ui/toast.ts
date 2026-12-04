"use client";

import { toast } from "sonner";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";

export type ToastKind = "success" | "error" | "warning" | "info";

export interface ToastDetails {
  description?: string;
  id?: string | number;
  duration?: number;
}

export interface ToastDispatchPayload {
  kind: ToastKind;
  title: string;
  description?: string;
  id?: string | number;
  duration: number;
  onDismiss: () => void;
  onAutoClose: () => void;
}

export interface ToastBackend {
  emit: (payload: ToastDispatchPayload) => string | number;
  /** Returns active toast count when the toaster UI is mounted, or `null` when unavailable. */
  getActiveCount?: () => number | null;
  dismiss?: (id?: string | number) => void;
}

export interface ToastControllerOptions {
  /** Time after Sonner starts closing before unlocking so the exit animation completes cleanly. */
  exitSettleMs?: number;
  /** Extra buffer past `duration + exitSettleMs` for safety self-healing if a callback never fires. */
  fallbackBufferMs?: number;
  now?: () => number;
  setTimer?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

interface ActiveToastState {
  token: number;
  id: string | number;
  startedAt: number;
  closing: boolean;
  unlockAt: number;
  fallbackExpiresAt: number;
  exitTimer: ReturnType<typeof setTimeout> | null;
}

/** Matches Sonner's 200ms TIME_BEFORE_UNMOUNT exit transition plus a small settle buffer. */
export const TOAST_EXIT_SETTLE_MS = 260;
const TOAST_FALLBACK_BUFFER_MS = 600;
const EXTERNAL_DISMISS_GRACE_MS = 100;

export const TOAST_DEFAULT_DURATIONS: Record<ToastKind, number> = {
  success: 2800,
  info: 2800,
  warning: 3200,
  error: 3200,
};

/**
 * Single-alert controller enforcing strict one-at-a-time toast presentation across
 * the entire application: while an alert is visible or animating out, any further
 * alert calls are dropped (never stacked, never queued, never timer-spammed).
 * Once the active alert finishes auto-closing or is manually dismissed/swiped away,
 * the next alert is allowed cleanly.
 */
export class ToastController {
  private active: ActiveToastState | null = null;
  private tokenCounter = 0;

  private readonly exitSettleMs: number;
  private readonly fallbackBufferMs: number;
  private readonly now: () => number;
  private readonly setTimer: (
    callback: () => void,
    delayMs: number
  ) => ReturnType<typeof setTimeout>;
  private readonly clearTimer: (handle: ReturnType<typeof setTimeout>) => void;

  constructor(
    private readonly backend: ToastBackend,
    options: ToastControllerOptions = {}
  ) {
    this.exitSettleMs = options.exitSettleMs ?? TOAST_EXIT_SETTLE_MS;
    this.fallbackBufferMs = options.fallbackBufferMs ?? TOAST_FALLBACK_BUFFER_MS;
    this.now = options.now ?? (() => Date.now());
    this.setTimer =
      options.setTimer ?? ((cb, ms) => globalThis.setTimeout(cb, ms));
    this.clearTimer =
      options.clearTimer ?? ((handle) => globalThis.clearTimeout(handle));
  }

  private clearActive(): void {
    if (this.active?.exitTimer !== null && this.active?.exitTimer !== undefined) {
      this.clearTimer(this.active.exitTimer);
    }
    this.active = null;
  }

  private markClosing(token: number): void {
    if (!this.active || this.active.token !== token || this.active.closing) {
      return;
    }

    const current = this.active;
    current.closing = true;
    current.unlockAt = this.now() + this.exitSettleMs;

    if (this.exitSettleMs <= 0) {
      this.clearActive();
      return;
    }

    current.exitTimer = this.setTimer(() => {
      if (this.active?.token === token) {
        this.active = null;
      }
    }, this.exitSettleMs);
  }

  private canShowNow(): boolean {
    const now = this.now();
    const backendCount = this.backend.getActiveCount
      ? this.backend.getActiveCount()
      : null;

    if (this.active) {
      if (this.active.closing) {
        if (now < this.active.unlockAt) {
          return false;
        }
        if (backendCount !== null && backendCount > 0) {
          return false;
        }
        this.clearActive();
      } else {
        // Still visibly displayed unless externally dismissed or stale without an active backend toast
        if (backendCount !== null) {
          if (backendCount > 0) {
            return false;
          }
          if (now >= this.active.startedAt + EXTERNAL_DISMISS_GRACE_MS) {
            this.clearActive();
          } else {
            return false;
          }
        } else if (now >= this.active.fallbackExpiresAt) {
          this.clearActive();
        } else {
          return false;
        }
      }
    }

    if (backendCount !== null && backendCount > 0) {
      return false;
    }

    return true;
  }

  public isActive(): boolean {
    return !this.canShowNow();
  }

  public show(
    kind: ToastKind,
    title: string,
    options?: {
      description?: string;
      id?: string | number;
      duration?: number;
    }
  ): string | number | undefined {
    if (!this.canShowNow()) {
      return undefined;
    }

    const duration =
      typeof options?.duration === "number" && Number.isFinite(options.duration)
        ? Math.max(400, options.duration)
        : options?.duration === Infinity
          ? Infinity
          : TOAST_DEFAULT_DURATIONS[kind];

    const token = ++this.tokenCounter;
    const startedAt = this.now();
    const fallbackExpiresAt = Number.isFinite(duration)
      ? startedAt + duration + this.exitSettleMs + this.fallbackBufferMs
      : Infinity;

    const handleClosed = () => {
      this.markClosing(token);
    };

    const emittedId = this.backend.emit({
      kind,
      title,
      description: options?.description,
      id: options?.id,
      duration,
      onDismiss: handleClosed,
      onAutoClose: handleClosed,
    });

    // Only set active state if the backend did not synchronously dismiss during emit
    if (this.tokenCounter === token && this.active === null) {
      this.active = {
        token,
        id: emittedId,
        startedAt,
        closing: false,
        unlockAt: fallbackExpiresAt,
        fallbackExpiresAt,
        exitTimer: null,
      };
    }

    return emittedId;
  }

  public dismiss(id?: string | number): void {
    const targetId = id ?? this.active?.id;
    this.backend.dismiss?.(targetId);
    if (this.active && (id === undefined || id === this.active.id)) {
      this.markClosing(this.active.token);
    }
  }

  public reset(): void {
    this.clearActive();
  }
}

let mountedToasterCount = 0;

/**
 * Registers the mounted root `<AppToaster />` instance so `ToastController` can
 * accurately read Sonner's live active toast state without deadlocking in
 * toaster-less environments.
 */
export function registerToasterMount(): () => void {
  mountedToasterCount += 1;
  return () => {
    mountedToasterCount = Math.max(0, mountedToasterCount - 1);
    if (mountedToasterCount === 0) {
      sharedToastController.reset();
    }
  };
}

const sonnerBackend: ToastBackend = {
  emit: ({ kind, title, description, id, duration, onDismiss, onAutoClose }) => {
    const toastOptions = {
      description,
      id,
      duration,
      onDismiss,
      onAutoClose,
    };

    switch (kind) {
      case "success":
        return toast.success(title, toastOptions);
      case "error":
        return toast.error(title, toastOptions);
      case "warning":
        return toast.warning(title, toastOptions);
      case "info":
        return toast.info(title, toastOptions);
    }
  },
  getActiveCount: () => {
    if (mountedToasterCount <= 0) {
      return null;
    }
    return toast.getToasts().length;
  },
  dismiss: (id) => {
    toast.dismiss(id);
  },
};

const sharedToastController = new ToastController(sonnerBackend);

export function notifySuccess(title: string, details?: ToastDetails) {
  if (typeof window === "undefined") return undefined;
  return sharedToastController.show("success", title, {
    description: details?.description,
    id: details?.id,
    duration: details?.duration,
  });
}

export function notifyError(
  title: string,
  errorOrDescription?: unknown,
  details?: Omit<ToastDetails, "description">
) {
  if (typeof window === "undefined") return undefined;
  const description =
    errorOrDescription !== undefined
      ? getFriendlyErrorMessage(
          errorOrDescription,
          "Please check your connection and try again."
        )
      : undefined;

  return sharedToastController.show("error", title, {
    description: description && description !== title ? description : undefined,
    id: details?.id,
    duration: details?.duration,
  });
}

export function notifyWarning(title: string, details?: ToastDetails) {
  if (typeof window === "undefined") return undefined;
  return sharedToastController.show("warning", title, {
    description: details?.description,
    id: details?.id,
    duration: details?.duration,
  });
}

export function notifyInfo(title: string, details?: ToastDetails) {
  if (typeof window === "undefined") return undefined;
  return sharedToastController.show("info", title, {
    description: details?.description,
    id: details?.id,
    duration: details?.duration,
  });
}

export function dismissActiveToast(id?: string | number) {
  if (typeof window === "undefined") return;
  sharedToastController.dismiss(id);
}
