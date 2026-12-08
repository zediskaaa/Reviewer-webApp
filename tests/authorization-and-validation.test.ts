import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isAdminRoutePath,
  isAdminUser,
  isUserEmailVerified,
  isUserSuspended,
  resolveAuthenticatedDestination,
  sanitizeRedirectPath,
} from "@/lib/supabase/auth-helpers";
import { deriveAdminAccountStatus } from "@/lib/supabase/admin-users";
import {
  SUBJECT_COLOR_GROUPS,
  SUBJECT_COLOR_PRESETS,
  SUBJECT_QUICK_SWATCHES,
  getSubjectColorLabel,
  hexToHsv,
  hsvToHex,
  normalizeSubjectHexColor,
} from "@/lib/subjects/colors";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import {
  LEGAL_DOCUMENTS,
  parseLegalConsent,
} from "@/lib/legal/policies";
import {
  questionInputSchema,
  registerSchema,
  resetPasswordSchema,
  subjectInputSchema,
} from "@/lib/validation/schemas";
import {
  validateBulkCsvImport,
  validateBulkJsonImport,
} from "@/lib/validation/bulk-import";

const TOPIC_ID = "22222222-2222-4222-8222-222222222101";

describe("Administrator authorization and account status checks", () => {
  it("grants admin access ONLY when server-managed app_metadata.role === 'admin'", () => {
    expect(
      isAdminUser({ app_metadata: { role: "admin" } })
    ).toBe(true);
  });

  it("rejects editable user_metadata.role spoofing and non-admin claims", () => {
    expect(
      isAdminUser({
        user_metadata: { role: "admin" },
        app_metadata: {},
      })
    ).toBe(false);

    expect(
      isAdminUser({
        app_metadata: { role: "student" },
      })
    ).toBe(false);

    expect(isAdminUser(null)).toBe(false);
    expect(isAdminUser(undefined)).toBe(false);
  });

  it("detects suspended accounts via banned_until or app_metadata.suspended", () => {
    const futureIso = new Date(Date.now() + 86_400_000).toISOString();
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();

    expect(isUserSuspended({ banned_until: futureIso })).toBe(true);
    expect(isUserSuspended({ app_metadata: { suspended: true } })).toBe(true);
    expect(isUserSuspended({ banned_until: pastIso, app_metadata: {} })).toBe(
      false
    );
    expect(
      isUserSuspended({ banned_until: null, app_metadata: { suspended: false } })
    ).toBe(false);
  });

  it("derives admin account status accurately across active, unverified, and suspended states", () => {
    const futureIso = new Date(Date.now() + 86_400_000).toISOString();

    expect(
      isUserEmailVerified({ email_confirmed_at: "2026-01-01T00:00:00Z" })
    ).toBe(true);
    expect(isUserEmailVerified({ email_confirmed_at: undefined })).toBe(false);

    expect(
      deriveAdminAccountStatus({
        email_confirmed_at: "2026-01-01T00:00:00Z",
        app_metadata: {},
        banned_until: null,
      })
    ).toBe("active");

    expect(
      deriveAdminAccountStatus({
        email_confirmed_at: undefined,
        app_metadata: {},
        banned_until: null,
      })
    ).toBe("unverified");

    // Suspension takes precedence even if email is verified
    expect(
      deriveAdminAccountStatus({
        email_confirmed_at: "2026-01-01T00:00:00Z",
        app_metadata: { suspended: true },
        banned_until: futureIso,
      })
    ).toBe("suspended");
  });
});

describe("Open-redirect prevention (sanitizeRedirectPath)", () => {
  it("allows internal allowlisted routes with query strings", () => {
    expect(sanitizeRedirectPath("/")).toBe("/");
    expect(sanitizeRedirectPath("/subjects")).toBe("/subjects");
    expect(sanitizeRedirectPath("/subjects/123?tab=topics")).toBe(
      "/subjects/123?tab=topics"
    );
    expect(sanitizeRedirectPath("/reset-password")).toBe("/reset-password");
    expect(sanitizeRedirectPath("/terms")).toBe("/terms");
    expect(sanitizeRedirectPath("/privacy")).toBe("/privacy");
    expect(sanitizeRedirectPath("/admin/users?page=2")).toBe(
      "/admin/users?page=2"
    );
  });

  it("blocks external URLs, protocol-relative URLs, backslashes, and unallowlisted paths", () => {
    expect(sanitizeRedirectPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/subjects\r\nLocation: https://evil.com")).toBe(
      "/"
    );
    expect(sanitizeRedirectPath("/unknown-route")).toBe("/");
    expect(sanitizeRedirectPath(null, "/login")).toBe("/login");
  });
});

describe("Role-isolated authentication routing (admin accounts have no workspace)", () => {
  const adminUser = { app_metadata: { role: "admin" } };
  const standardUser = { app_metadata: { role: "student" } };

  it("identifies admin route paths accurately", () => {
    expect(isAdminRoutePath("/admin")).toBe(true);
    expect(isAdminRoutePath("/admin/users")).toBe(true);
    expect(isAdminRoutePath("/admin/users?page=2")).toBe(true);
    expect(isAdminRoutePath("/")).toBe(false);
    expect(isAdminRoutePath("/subjects")).toBe(false);
    expect(isAdminRoutePath("/administrator")).toBe(false);
  });

  it("always routes administrator accounts into /admin and blocks workspace destinations", () => {
    expect(resolveAuthenticatedDestination(adminUser, null)).toBe("/admin");
    expect(resolveAuthenticatedDestination(adminUser, "/")).toBe("/admin");
    expect(resolveAuthenticatedDestination(adminUser, "/subjects")).toBe("/admin");
    expect(resolveAuthenticatedDestination(adminUser, "/reviewers/abc")).toBe(
      "/admin"
    );
    expect(
      resolveAuthenticatedDestination(adminUser, "/settings?deleteAccount=1")
    ).toBe("/admin");
    expect(resolveAuthenticatedDestination(adminUser, "/quiz")).toBe("/admin");
    expect(
      resolveAuthenticatedDestination(adminUser, "https://evil.example/phish")
    ).toBe("/admin");
    expect(resolveAuthenticatedDestination(adminUser, "/admin")).toBe("/admin");
    expect(
      resolveAuthenticatedDestination(adminUser, "/admin/users?page=2")
    ).toBe("/admin/users?page=2");
  });

  it("routes standard accounts into the workspace and blocks /admin destinations", () => {
    expect(resolveAuthenticatedDestination(standardUser, null)).toBe("/");
    expect(resolveAuthenticatedDestination(standardUser, "/admin")).toBe("/");
    expect(
      resolveAuthenticatedDestination(standardUser, "/admin/users?page=2")
    ).toBe("/");
    expect(
      resolveAuthenticatedDestination(standardUser, "/subjects/123?tab=topics")
    ).toBe("/subjects/123?tab=topics");
    expect(
      resolveAuthenticatedDestination(standardUser, "//evil.example")
    ).toBe("/");
  });

  it("removes workspace links from AdminShell and enforces admin redirects across workspace entrypoints", () => {
    const readRepoFile = (relPath: string) =>
      fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");

    const adminShell = readRepoFile("components/admin/admin-shell.tsx");
    expect(adminShell).not.toContain("My Workspace");
    expect(adminShell).not.toContain('href="/"');

    const rootPage = readRepoFile("app/page.tsx");
    expect(rootPage).toContain("if (auth.isAdmin)");
    expect(rootPage).toContain('redirect("/admin")');

    const workspaceLayout = readRepoFile("app/(workspace)/layout.tsx");
    expect(workspaceLayout).toContain("if (auth.isAdmin)");
    expect(workspaceLayout).toContain('redirect("/admin")');

    const proxy = readRepoFile("lib/supabase/proxy.ts");
    expect(proxy).toContain("isAdminUser(user) && !isAdminRoute");

    const sidebar = readRepoFile("components/layout/sidebar.tsx");
    const dock = readRepoFile("components/layout/floating-navigation-dock.tsx");
    expect(sidebar).not.toContain('href="/admin"');
    expect(dock).not.toContain('href="/admin"');

    const studyActions = readRepoFile("features/study/actions.ts");
    const imageActions = readRepoFile("features/images/actions.ts");
    expect(studyActions).toContain("requireWorkspaceUser");
    expect(studyActions).not.toContain("requireVerifiedUser");
    expect(imageActions).toContain("requireWorkspaceUser");
    expect(imageActions).not.toContain("requireVerifiedUser");
  });
});

describe("Authentication schemas & legal policy records", () => {
  it("enforces strong passwords, matching confirmation, and explicit legal consent on registration", () => {
    expect(
      registerSchema.safeParse({
        email: "student@example.com",
        password: "Password123",
        confirmPassword: "Password123",
        acceptedLegal: true,
      }).success
    ).toBe(true);

    expect(
      registerSchema.safeParse({
        email: "student@example.com",
        password: "Password123",
        confirmPassword: "Password123",
        acceptedLegal: false,
      }).success
    ).toBe(false);

    expect(
      registerSchema.safeParse({
        email: "student@example.com",
        password: "weak",
        confirmPassword: "weak",
        acceptedLegal: true,
      }).success
    ).toBe(false);

    expect(
      resetPasswordSchema.safeParse({
        password: "NewPassword1",
        confirmPassword: "DifferentPassword1",
      }).success
    ).toBe(false);
  });

  it("parses recorded legal consent metadata safely and validates centralized policy structure", () => {
    expect(
      parseLegalConsent({
        legal_consent: {
          terms_version: "1.0",
          privacy_version: "1.0",
          accepted_at: "2026-12-04T04:00:00.000Z",
        },
      })
    ).toEqual({
      termsVersion: "1.0",
      privacyVersion: "1.0",
      acceptedAt: "2026-12-04T04:00:00.000Z",
    });

    expect(parseLegalConsent(null)).toBeNull();
    expect(parseLegalConsent({ legal_consent: { terms_version: "1.0" } })).toBeNull();

    for (const doc of [LEGAL_DOCUMENTS.terms, LEGAL_DOCUMENTS.privacy]) {
      expect(doc.version.length).toBeGreaterThan(0);
      expect(doc.sections.length).toBeGreaterThanOrEqual(10);
      const ids = new Set(doc.sections.map((s) => s.id));
      expect(ids.size).toBe(doc.sections.length);
    }
  });
});

describe("Question schema & bulk import validation", () => {
  it("rejects Multiple Choice when correctChoiceId does not match any choice", () => {
    const res = questionInputSchema.safeParse({
      topic_id: TOPIC_ID,
      type: "multiple_choice",
      question: "Pick A",
      choices: [
        { id: "a", text: "Alpha" },
        { id: "b", text: "Beta" },
      ],
      answer: { correctChoiceId: "z" },
    });
    expect(res.success).toBe(false);
  });

  it("rejects Modified True/False when isTrue is false with no acceptedCorrections", () => {
    const res = questionInputSchema.safeParse({
      topic_id: TOPIC_ID,
      type: "modified_true_or_false",
      question: "The [nucleus] makes ATP.",
      choices: { underlinedTerm: "nucleus" },
      answer: { isTrue: false, acceptedCorrections: [] },
    });
    expect(res.success).toBe(false);
  });

  it("validates structured JSON and CSV bulk imports row by row", () => {
    const jsonPayload = JSON.stringify([
      {
        type: "true_or_false",
        question: "DNA replication is semi-conservative.",
        choices: null,
        answer: { correct: true },
      },
      {
        type: "identification",
        question: "Missing accepted answers should fail",
        choices: null,
        answer: { acceptedAnswers: [] },
      },
    ]);

    const jsonRes = validateBulkJsonImport(jsonPayload, TOPIC_ID);
    expect(jsonRes.rows).toHaveLength(2);
    expect(jsonRes.rows[0]?.valid).toBe(true);
    expect(jsonRes.rows[1]?.valid).toBe(false);

    const csvPayload = [
      "type,question,choices_json,answer_json,explanation",
      'true_or_false,"Enzymes lower activation energy.",,"{""correct"":true}","Catalysts reduce Ea."',
    ].join("\n");

    const csvRes = validateBulkCsvImport(csvPayload, TOPIC_ID);
    expect(csvRes.parseError).toBeUndefined();
    expect(csvRes.rows).toHaveLength(1);
    expect(csvRes.rows[0]?.valid).toBe(true);
  });
});

describe("User-safe error message sanitization (getFriendlyErrorMessage)", () => {
  it("never exposes raw database, RLS, network, or stack error strings", () => {
    expect(
      getFriendlyErrorMessage(
        'new row violates row-level security policy for table "subjects"'
      )
    ).toBe("You do not have permission to access or modify this item.");

    expect(
      getFriendlyErrorMessage("TypeError: Failed to fetch")
    ).toBe("Connection interrupted. Check your internet connection and try again.");

    expect(
      getFriendlyErrorMessage(
        'syntax error at or near "SELECT" relation "public.questions" SQLSTATE 42601',
        "Unable to save changes."
      )
    ).toBe("Unable to save changes.");

    expect(
      getFriendlyErrorMessage("Please enter a subject name.")
    ).toBe("Please enter a subject name.");
  });
});

describe("Subject cover image validation (subjectInputSchema)", () => {
  it("defaults cover fields when omitted and accepts valid UUIDs with clamped focal coordinates", () => {
    const basic = subjectInputSchema.safeParse({
      name: "ITSP4B",
      description: "Networking",
    });
    expect(basic.success).toBe(true);
    if (basic.success) {
      expect(basic.data.cover_image_id).toBeNull();
      expect(basic.data.cover_position_x).toBe(50);
      expect(basic.data.cover_position_y).toBe(50);
    }

    const withCover = subjectInputSchema.safeParse({
      name: "ITSP4B",
      description: "Networking",
      cover_image_id: "55555555-5555-4555-8555-555555555101",
      cover_position_x: 140.4,
      cover_position_y: -12.8,
    });
    expect(withCover.success).toBe(true);
    if (withCover.success) {
      expect(withCover.data.cover_image_id).toBe(
        "55555555-5555-4555-8555-555555555101"
      );
      expect(withCover.data.cover_position_x).toBe(100);
      expect(withCover.data.cover_position_y).toBe(0);
    }

    const cleared = subjectInputSchema.safeParse({
      name: "ITSP4B",
      cover_image_id: "",
    });
    expect(cleared.success).toBe(true);
    if (cleared.success) {
      expect(cleared.data.cover_image_id).toBeNull();
    }

    const invalidUuid = subjectInputSchema.safeParse({
      name: "ITSP4B",
      cover_image_id: "not-a-uuid",
    });
    expect(invalidUuid.success).toBe(false);
  });

  it("supports optional hex subject colors, normalizes valid codes, rejects invalid inputs, and ships a rich curated palette", () => {
    expect(SUBJECT_COLOR_GROUPS.length).toBeGreaterThanOrEqual(6);
    expect(SUBJECT_COLOR_PRESETS.length).toBeGreaterThanOrEqual(36);
    expect(new Set(SUBJECT_COLOR_PRESETS.map((c) => c.hex)).size).toBe(
      SUBJECT_COLOR_PRESETS.length
    );

    expect(normalizeSubjectHexColor("5b3fd6")).toBe("#5B3FD6");
    expect(normalizeSubjectHexColor("#f0a")).toBe("#FF00AA");
    expect(normalizeSubjectHexColor("")).toBeNull();
    expect(normalizeSubjectHexColor("red")).toBeNull();
    expect(getSubjectColorLabel("#5B3FD6")).toBe("Folionz Violet");
    expect(SUBJECT_QUICK_SWATCHES).toHaveLength(12);
    expect(hsvToHex({ h: 0, s: 100, v: 100 })).toBe("#FF0000");
    expect(hsvToHex({ h: 120, s: 100, v: 100 })).toBe("#00FF00");
    expect(hsvToHex({ h: 240, s: 100, v: 100 })).toBe("#0000FF");
    expect(hsvToHex(hexToHsv("#5B3FD6"))).toMatch(/^#[0-9A-F]{6}$/);

    const omitted = subjectInputSchema.safeParse({ name: "Chemistry" });
    expect(omitted.success).toBe(true);
    if (omitted.success) expect(omitted.data.color).toBeNull();

    const colored = subjectInputSchema.safeParse({
      name: "Chemistry",
      color: "#059669",
    });
    expect(colored.success).toBe(true);
    if (colored.success) expect(colored.data.color).toBe("#059669");

    const shortHex = subjectInputSchema.safeParse({
      name: "Chemistry",
      color: "#0af",
    });
    expect(shortHex.success).toBe(true);
    if (shortHex.success) expect(shortHex.data.color).toBe("#00AAFF");

    const cleared = subjectInputSchema.safeParse({
      name: "Chemistry",
      color: "",
    });
    expect(cleared.success).toBe(true);
    if (cleared.success) expect(cleared.data.color).toBeNull();

    const invalidColor = subjectInputSchema.safeParse({
      name: "Chemistry",
      color: "javascript:alert(1)",
    });
    expect(invalidColor.success).toBe(false);
  });
});
