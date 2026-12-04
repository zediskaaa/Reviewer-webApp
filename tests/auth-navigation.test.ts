import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  navigateAcrossAuthBoundary,
  sanitizeAuthBoundaryTarget,
} from "@/lib/routing/auth-navigation";

const ROOT = process.cwd();

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("Auth boundary navigation sanitization and execution", () => {
  it("allows workspace, admin, legal, and explicit auth boundary targets with query params", () => {
    expect(sanitizeAuthBoundaryTarget("/")).toBe("/");
    expect(sanitizeAuthBoundaryTarget("/subjects/123?tab=topics")).toBe(
      "/subjects/123?tab=topics"
    );
    expect(sanitizeAuthBoundaryTarget("/admin/users")).toBe("/admin/users");
    expect(sanitizeAuthBoundaryTarget("/login")).toBe("/login");
    expect(sanitizeAuthBoundaryTarget("/login?reset=1")).toBe("/login?reset=1");
    expect(
      sanitizeAuthBoundaryTarget("/verify-email?email=student%40example.com")
    ).toBe("/verify-email?email=student%40example.com");
  });

  it("blocks external URLs, protocol-relative URLs, backslashes, control chars, and unknown paths", () => {
    expect(sanitizeAuthBoundaryTarget("https://evil.example")).toBe("/");
    expect(sanitizeAuthBoundaryTarget("//evil.example/login")).toBe("/");
    expect(sanitizeAuthBoundaryTarget("/\\evil.example")).toBe("/");
    expect(sanitizeAuthBoundaryTarget("javascript:alert(1)")).toBe("/");
    expect(sanitizeAuthBoundaryTarget("/login\r\nSet-Cookie: x=1")).toBe("/");
    expect(sanitizeAuthBoundaryTarget("/unknown-route")).toBe("/");
    expect(sanitizeAuthBoundaryTarget(null)).toBe("/");
    expect(sanitizeAuthBoundaryTarget(undefined)).toBe("/");
  });

  it("performs clean full-document navigation via location.replace with sanitized target", () => {
    const replace = vi.fn();
    const assign = vi.fn();

    const resolved = navigateAcrossAuthBoundary("/subjects", {
      replace,
      assign,
    });

    expect(resolved).toBe("/subjects");
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/subjects");
    expect(assign).not.toHaveBeenCalled();

    const blocked = navigateAcrossAuthBoundary("https://evil.example/phish", {
      replace,
    });
    expect(blocked).toBe("/");
    expect(replace).toHaveBeenLastCalledWith("/");
  });
});

describe("Post-sign-in blank white screen regression guards", () => {
  it("does not chain router.replace() + router.refresh() on sign-in, sign-out, or reset-password", () => {
    const authBoundaryFiles = [
      "app/(auth)/login/page.tsx",
      "app/(auth)/reset-password/page.tsx",
      "components/layout/sidebar.tsx",
      "components/layout/floating-navigation-dock.tsx",
    ];

    for (const relPath of authBoundaryFiles) {
      const src = readProjectFile(relPath);
      expect(src).toContain("navigateAcrossAuthBoundary");
      expect(src).not.toContain("router.refresh()");
    }
  });

  it("disables automatic pre-auth prefetching of `/` inside auth shell headers", () => {
    const mobileShell = readProjectFile("components/auth/auth-shell.tsx");
    const desktopLayout = readProjectFile(
      "components/auth/auth-desktop-layout.tsx"
    );

    expect(mobileShell).toMatch(/<Link[\s\S]*?href="\/"[\s\S]*?prefetch=\{false\}/);
    expect(desktopLayout).toMatch(
      /<Link[\s\S]*?href="\/"[\s\S]*?prefetch=\{false\}/
    );
  });

  it("marks auth redirects as private, no-store to prevent stale browser/WebView redirect caching", () => {
    const proxySrc = readProjectFile("lib/supabase/proxy.ts");
    const confirmSrc = readProjectFile("app/auth/confirm/route.ts");

    expect(proxySrc).toContain('"Cache-Control", "private, no-store, max-age=0"');
    expect(confirmSrc).toContain(
      '"Cache-Control", "private, no-store, max-age=0"'
    );
  });

  it("provides critical pre-CSS theme canvas styles and a themed root global-error boundary", () => {
    const rootLayout = readProjectFile("app/layout.tsx");
    const globalError = readProjectFile("app/global-error.tsx");

    expect(rootLayout).toContain("criticalThemeCanvasCss");
    expect(rootLayout).toContain("#0e0e11");
    expect(globalError).toContain("reviewer_app:v2:theme");
    expect(globalError).toContain("#0e0e11");
  });
});
