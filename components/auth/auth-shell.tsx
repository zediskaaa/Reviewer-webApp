"use client";

import * as React from "react";
import Link from "next/link";
import { BrandMark } from "@/components/ui/brand-mark";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AuthShellProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({
  title,
  description,
  children,
  footer,
}: AuthShellProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-[440px] space-y-5">
        <div className="flex items-center justify-between px-1">
          <Link
            href="/"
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

        <Card>
          <CardHeader className="space-y-1 pb-3">
            <CardTitle className="text-2xl font-semibold tracking-tight">
              {title}
            </CardTitle>
            {description ? (
              <CardDescription>{description}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">{children}</CardContent>
        </Card>

        {footer ? (
          <div className="text-center text-sm text-muted-foreground">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
