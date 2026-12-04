"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/ui/brand-mark";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { MobileInstallPromptLink } from "@/components/landing/mobile-app-download";

interface AuthShellProps {
  title: string;
  /** Optional refined heading displayed on the desktop split-screen panel (falls back to `title`). */
  desktopTitle?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({
  title,
  desktopTitle,
  description,
  children,
  footer,
}: AuthShellProps) {
  const pathname = usePathname();
  const resolvedDesktopTitle = desktopTitle ?? title;

  return (
    <div className="folio-auth-shell-wrap">
      {/* Mobile / Tablet / iPad / App-Shell Header (hidden on desktop split-screen) */}
      <div className="folio-auth-mobile-header">
        <Link
          href="/"
          prefetch={false}
          className="group inline-flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <BrandMark size="lg" />
          <div>
            <p className="text-[20px] font-bold leading-none tracking-[-0.03em] text-foreground transition-opacity group-hover:opacity-90">
              folion<span className="text-brand">z</span>
            </p>
            <p className="mt-1 text-xs text-subtle-foreground">
              Your knowledge, organized.
            </p>
          </div>
        </Link>

        <ThemeToggleButton />
      </div>

      {/* Coordinated Panel Switch Container — transitions smoothly between auth views */}
      <div key={pathname} className="folio-auth-panel-switch">
        <div className="folio-auth-card-frame">
          <div className="folio-auth-card-header">
            <h1 className="folio-auth-heading">
              <span className="folio-auth-heading-mobile text-2xl font-semibold tracking-tight text-foreground">
                {title}
              </span>
              <span className="folio-auth-heading-desktop font-landing-display text-[2rem] font-extrabold leading-[1.1] tracking-[-0.035em] text-[var(--auth-ink)]">
                {resolvedDesktopTitle}
              </span>
            </h1>
            {description ? (
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>

          <div className="folio-auth-card-body">{children}</div>
        </div>

        {footer ? (
          <div className="folio-auth-footer text-center text-sm text-muted-foreground">
            {footer}
            <MobileInstallPromptLink />
          </div>
        ) : (
          <MobileInstallPromptLink className="mt-4" />
        )}
      </div>
    </div>
  );
}
