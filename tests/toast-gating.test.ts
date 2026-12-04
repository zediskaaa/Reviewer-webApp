import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  TOAST_EXIT_SETTLE_MS,
  ToastController,
  type ToastBackend,
  type ToastDispatchPayload,
} from "@/lib/ui/toast";

const ROOT = path.resolve(__dirname, "..");

function createFakeToastHarness() {
  let currentNow = 10_000;
  let nextId = 1;
  let activePayload: (ToastDispatchPayload & { emittedId: number }) | null = null;
  let activeCount = 0;
  const emitted: Array<ToastDispatchPayload & { emittedId: number }> = [];

  const backend: ToastBackend = {
    emit: (payload) => {
      const emittedId = nextId++;
      const record = { ...payload, emittedId };
      emitted.push(record);
      activePayload = record;
      activeCount = 1;
      return emittedId;
    },
    getActiveCount: () => activeCount,
    dismiss: () => {
      activeCount = 0;
    },
  };

  const controller = new ToastController(backend, {
    now: () => currentNow,
    exitSettleMs: TOAST_EXIT_SETTLE_MS,
    setTimer: (cb, ms) => globalThis.setTimeout(cb, ms),
    clearTimer: (handle) => globalThis.clearTimeout(handle),
  });

  const advanceClock = (ms: number) => {
    currentNow += ms;
    vi.advanceTimersByTime(ms);
  };

  const triggerAutoClose = () => {
    const target = activePayload;
    if (!target) return;
    target.onAutoClose();
    // Simulate Sonner's 200ms TIME_BEFORE_UNMOUNT removal
    globalThis.setTimeout(() => {
      if (activePayload?.emittedId === target.emittedId) {
        activePayload = null;
        activeCount = 0;
      }
    }, 200);
  };

  const triggerManualDismiss = () => {
    const target = activePayload;
    if (!target) return;
    target.onDismiss();
    globalThis.setTimeout(() => {
      if (activePayload?.emittedId === target.emittedId) {
        activePayload = null;
        activeCount = 0;
      }
    }, 200);
  };

  return {
    controller,
    emitted,
    advanceClock,
    triggerAutoClose,
    triggerManualDismiss,
    getActiveCount: () => activeCount,
    setActiveCount: (n: number) => {
      activeCount = n;
    },
  };
}

describe("ToastController strict one-at-a-time non-spammable gating", () => {
  it("blocks repeated rapid triggers while an alert is visible and allows a fresh alert only after it disappears", () => {
    vi.useFakeTimers();
    try {
      const harness = createFakeToastHarness();

      // Tap 1: shows "Answer required"
      const first = harness.controller.show("error", "Answer required", {
        description: "Enter or select an answer before checking.",
      });
      expect(first).toBe(1);
      expect(harness.emitted).toHaveLength(1);
      expect(harness.controller.isActive()).toBe(true);

      // Taps 2..10 while visible: strictly dropped (zero stacking, zero queueing)
      for (let i = 0; i < 9; i += 1) {
        harness.advanceClock(250);
        expect(
          harness.controller.show("error", "Answer required", {
            description: "Enter or select an answer before checking.",
          })
        ).toBeUndefined();
      }
      expect(harness.emitted).toHaveLength(1);

      // Sonner starts auto-closing -> still blocked while exit animation is in progress
      harness.triggerAutoClose();
      harness.advanceClock(150);
      expect(
        harness.controller.show("error", "Answer required")
      ).toBeUndefined();
      expect(harness.emitted).toHaveLength(1);

      // Exit animation + settle window completes -> alert is gone -> next tap works
      harness.advanceClock(TOAST_EXIT_SETTLE_MS);
      expect(harness.controller.isActive()).toBe(false);

      const second = harness.controller.show("error", "Answer required", {
        description: "Enter or select an answer before checking.",
      });
      expect(second).toBe(2);
      expect(harness.emitted).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("enforces single-alert visibility across different toast kinds (never stacks success/info/warning/error)", () => {
    vi.useFakeTimers();
    try {
      const harness = createFakeToastHarness();

      expect(harness.controller.show("success", "Question bookmarked")).toBe(1);
      expect(harness.controller.show("success", "Bookmark removed")).toBeUndefined();
      expect(harness.controller.show("warning", "1 minute remaining")).toBeUndefined();
      expect(harness.controller.show("info", "Offline cache active")).toBeUndefined();
      expect(harness.controller.show("error", "Answer required")).toBeUndefined();
      expect(harness.emitted).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("unlocks promptly after the user manually closes or swipes away the active alert", () => {
    vi.useFakeTimers();
    try {
      const harness = createFakeToastHarness();

      expect(harness.controller.show("error", "Answer required")).toBe(1);
      harness.advanceClock(400);

      // User taps close (X) or swipes alert away early
      harness.triggerManualDismiss();
      harness.advanceClock(TOAST_EXIT_SETTLE_MS + 10);

      // Ready immediately without waiting for the original 3.2s auto-close duration
      expect(harness.controller.show("success", "Preferences saved")).toBe(2);
      expect(harness.emitted).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays locked while a toast is hover-paused past its normal duration, then unlocks after close", () => {
    vi.useFakeTimers();
    try {
      const harness = createFakeToastHarness();

      expect(harness.controller.show("info", "Deck shuffled", { duration: 2800 })).toBe(1);

      // Simulate user hovering on the toast for 8 seconds (activeCount remains 1)
      harness.advanceClock(8_000);
      expect(harness.controller.show("info", "Deck shuffled")).toBeUndefined();
      expect(harness.emitted).toHaveLength(1);

      // User leaves hover -> toast auto-closes -> exit settles -> next alert allowed
      harness.triggerAutoClose();
      harness.advanceClock(TOAST_EXIT_SETTLE_MS + 10);
      expect(harness.controller.show("info", "Deck shuffled")).toBe(2);
      expect(harness.emitted).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("self-heals after fallback expiry when no toaster backend count is available", () => {
    vi.useFakeTimers();
    try {
      let now = 5_000;
      let count = 0;
      const controller = new ToastController(
        {
          emit: () => ++count,
          getActiveCount: () => null,
        },
        {
          now: () => now,
          exitSettleMs: 260,
          fallbackBufferMs: 400,
        }
      );

      expect(controller.show("success", "Saved", { duration: 1000 })).toBe(1);
      now += 1_200;
      expect(controller.show("success", "Saved", { duration: 1000 })).toBeUndefined();

      now += 600; // past duration (1000) + exit (260) + buffer (400)
      expect(controller.show("success", "Saved", { duration: 1000 })).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("app-wide single-toast architecture invariants", () => {
  it("configures AppToaster with visibleToasts={1}, expand={false}, and mount registration", () => {
    const toasterSource = fs.readFileSync(
      path.join(ROOT, "components/ui/toaster.tsx"),
      "utf8"
    );
    expect(toasterSource).toContain("visibleToasts={1}");
    expect(toasterSource).toContain("expand={false}");
    expect(toasterSource).toContain("registerToasterMount()");
  });

  it("routes all app notifications strictly through lib/ui/toast.ts without direct sonner imports or window.alert", () => {
    const allowedDirectSonner = new Set([
      path.normalize("lib/ui/toast.ts"),
      path.normalize("components/ui/toaster.tsx"),
    ]);

    const walk = (dir: string, acc: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, acc);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          acc.push(full);
        }
      }
      return acc;
    };

    const files = [
      ...walk(path.join(ROOT, "app")),
      ...walk(path.join(ROOT, "components")),
      ...walk(path.join(ROOT, "lib")),
      ...walk(path.join(ROOT, "hooks")),
    ];

    const violations: string[] = [];
    for (const file of files) {
      const rel = path.normalize(path.relative(ROOT, file));
      const content = fs.readFileSync(file, "utf8");
      if (!allowedDirectSonner.has(rel) && /from\s+["']sonner["']/.test(content)) {
        violations.push(`${rel}: direct sonner import bypasses single-toast gate`);
      }
      if (/\bwindow\.alert\s*\(/.test(content)) {
        violations.push(`${rel}: window.alert bypasses single-toast gate`);
      }
    }

    expect(violations).toEqual([]);
  });
});
