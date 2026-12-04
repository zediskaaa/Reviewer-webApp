"use client";

import * as React from "react";
import Link from "next/link";
import { BrandMark } from "@/components/ui/brand-mark";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { HeroLogoCenterpiece } from "@/components/landing/hero-logo-centerpiece";
import { isInstalledAppShellClient } from "@/lib/routing/entry-policy";

function subscribeAppShellMode(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getAppShellSnapshot(): boolean {
  return isInstalledAppShellClient();
}

/**
 * Persistent desktop/laptop split-screen authentication layout hosted in
 * `app/(auth)/layout.tsx`.
 *
 * - On desktop & laptop browsers (`>=1024px`, fine pointer, hover-capable, not
 *   running inside an installed mobile/PWA shell), renders the dark editorial
 *   branding panel on the left and the theme-aware authentication panel on the
 *   right. Navigating between Sign in, Create account, and password recovery
 *   never unmounts or reanimates the branding panel or floating official logo.
 * - On phones, tablets, iPads, and installed app shells, hides the desktop
 *   branding split cleanly via CSS media queries + app-shell attribute so the
 *   existing mobile card authentication layout is preserved untouched.
 */
export function AuthDesktopLayout({ children }: { children: React.ReactNode }) {
  const isAppShell = React.useSyncExternalStore(
    subscribeAppShellMode,
    getAppShellSnapshot,
    () => false
  );

  return (
    <div
      data-app-shell={isAppShell ? "true" : "false"}
      className="folio-auth-grid"
    >
      {/* Left Side — Persistent Dark Editorial Branding Panel (Desktop & Laptop Only) */}
      <aside
        aria-label="folionz brand overview"
        className="folio-auth-brand-panel"
      >
        {/* Subtle calibrated ambient lavender wash */}
        <div
          aria-hidden="true"
          className="folio-auth-brand-ambient pointer-events-none absolute inset-0"
        />

        {/* Top Brand Lockup (Official folion-logo.png via BrandMark) */}
        <div className="folio-editorial-reveal-1 relative z-10 flex items-center justify-between">
          <Link
            href="/"
            prefetch={false}
            className="group inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D0C12]"
          >
            <BrandMark size="sm" />
            <span className="font-landing-display text-[19px] font-extrabold leading-none tracking-[-0.04em] text-[#F5F2FA] transition-opacity duration-200 group-hover:opacity-85">
              folion<span className="text-[#A685E8]">z</span>
            </span>
          </Link>
        </div>

        {/* Centerpiece — Dimensional Animated Official Logo */}
        <div className="relative z-10 my-auto flex flex-1 items-center justify-center py-4">
          <HeroLogoCenterpiece variant="auth" />
        </div>

        {/* Bottom Editorial Copy Block */}
        <div className="relative z-10 space-y-4">
          <h2 className="text-[clamp(1.85rem,2.65vw,2.7rem)] leading-[1.06] tracking-[-0.04em] text-[#F5F2FA]">
            <span className="folio-line-mask">
              <span className="folio-mask-line-1 font-landing-display font-extrabold">
                Learn with intention.
              </span>
            </span>
            <span className="folio-line-mask mt-0.5">
              <span className="folio-mask-line-2 font-editorial text-[1.1em] font-normal italic leading-[1.02] tracking-[-0.015em] text-[#C6ACEE]">
                Remember with clarity.
              </span>
            </span>
          </h2>

          <p className="folio-editorial-reveal-3 max-w-[38ch] text-[14.5px] leading-[1.68] text-[#A9A0B8] xl:text-[15.5px]">
            Your notes, flashcards, and quizzes. One thoughtfully organized study
            workspace.
          </p>

          <p className="folio-editorial-reveal-4 pt-1 text-[11px] font-medium uppercase tracking-[0.22em] text-[#8B819E]">
            Organize. Review. Remember.
          </p>
        </div>
      </aside>

      {/* Right Side — Theme-Responsive Authentication Workspace */}
      <div className="folio-auth-form-panel">
        {/* Desktop Upper-Right Theme Switcher */}
        <div className="folio-auth-desktop-topbar">
          <ThemeToggleButton size="iconSm" withTooltip />
        </div>

        {/* Auth Form Slot */}
        <div className="folio-auth-form-stage">{children}</div>
      </div>
    </div>
  );
}
