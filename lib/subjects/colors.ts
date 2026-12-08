import type * as React from "react";

export interface SubjectColorPreset {
  hex: string;
  name: string;
  family: string;
}

export interface SubjectColorGroup {
  id: string;
  label: string;
  colors: readonly SubjectColorPreset[];
}

/**
 * 36 curated, high-craft subject colors organized into 6 harmonious families.
 * Every color works cleanly as a soft tinted surface, crisp accent strip, and
 * icon/badge highlight in both light and dark themes while maintaining WCAG AA
 * foreground contrast.
 */
export const SUBJECT_COLOR_GROUPS: readonly SubjectColorGroup[] = [
  {
    id: "reds",
    label: "Reds & Corals",
    colors: [
      { hex: "#DC2626", name: "Crimson", family: "Reds & Corals" },
      { hex: "#E11D48", name: "Rose", family: "Reds & Corals" },
      { hex: "#F43F5E", name: "Coral", family: "Reds & Corals" },
      { hex: "#FB7185", name: "Blush", family: "Reds & Corals" },
      { hex: "#9F1239", name: "Ruby", family: "Reds & Corals" },
      { hex: "#C2410C", name: "Terracotta", family: "Reds & Corals" },
    ],
  },
  {
    id: "warm",
    label: "Oranges & Golds",
    colors: [
      { hex: "#EA580C", name: "Ember", family: "Oranges & Golds" },
      { hex: "#F97316", name: "Tangerine", family: "Oranges & Golds" },
      { hex: "#D97706", name: "Amber", family: "Oranges & Golds" },
      { hex: "#F59E0B", name: "Marigold", family: "Oranges & Golds" },
      { hex: "#CA8A04", name: "Honey", family: "Oranges & Golds" },
      { hex: "#A16207", name: "Ochre", family: "Oranges & Golds" },
    ],
  },
  {
    id: "greens",
    label: "Greens & Teals",
    colors: [
      { hex: "#65A30D", name: "Sage", family: "Greens & Teals" },
      { hex: "#16A34A", name: "Leaf", family: "Greens & Teals" },
      { hex: "#15803D", name: "Forest", family: "Greens & Teals" },
      { hex: "#059669", name: "Emerald", family: "Greens & Teals" },
      { hex: "#0D9488", name: "Teal", family: "Greens & Teals" },
      { hex: "#0F766E", name: "Pine", family: "Greens & Teals" },
    ],
  },
  {
    id: "blues",
    label: "Blues & Cyans",
    colors: [
      { hex: "#0891B2", name: "Cyan", family: "Blues & Cyans" },
      { hex: "#0284C7", name: "Sky", family: "Blues & Cyans" },
      { hex: "#3B82F6", name: "Cerulean", family: "Blues & Cyans" },
      { hex: "#2563EB", name: "Cobalt", family: "Blues & Cyans" },
      { hex: "#1D4ED8", name: "Royal", family: "Blues & Cyans" },
      { hex: "#1E3A8A", name: "Navy", family: "Blues & Cyans" },
    ],
  },
  {
    id: "purples",
    label: "Purples & Pinks",
    colors: [
      { hex: "#4F46E5", name: "Indigo", family: "Purples & Pinks" },
      { hex: "#5B3FD6", name: "Folionz Violet", family: "Purples & Pinks" },
      { hex: "#7C3AED", name: "Amethyst", family: "Purples & Pinks" },
      { hex: "#9333EA", name: "Orchid", family: "Purples & Pinks" },
      { hex: "#C026D3", name: "Fuchsia", family: "Purples & Pinks" },
      { hex: "#DB2777", name: "Magenta", family: "Purples & Pinks" },
    ],
  },
  {
    id: "neutrals",
    label: "Neutrals & Earth",
    colors: [
      { hex: "#78350F", name: "Cocoa", family: "Neutrals & Earth" },
      { hex: "#92400E", name: "Cinnamon", family: "Neutrals & Earth" },
      { hex: "#57534E", name: "Espresso", family: "Neutrals & Earth" },
      { hex: "#64748B", name: "Slate", family: "Neutrals & Earth" },
      { hex: "#475569", name: "Steel", family: "Neutrals & Earth" },
      { hex: "#334155", name: "Charcoal", family: "Neutrals & Earth" },
    ],
  },
];

export const SUBJECT_COLOR_PRESETS: readonly SubjectColorPreset[] =
  SUBJECT_COLOR_GROUPS.flatMap((group) => group.colors);

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const SHORT_HEX_RE = /^#([0-9A-Fa-f]{3})$/;

export function isValidSubjectHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim());
}

/**
 * Normalizes a hex color string (supports `#RGB` or `#RRGGBB`, with or without leading `#`)
 * into canonical uppercase `#RRGGBB`, or returns `null` if invalid/empty.
 */
export function normalizeSubjectHexColor(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (HEX_COLOR_RE.test(withHash)) {
    return withHash.toUpperCase();
  }
  const shortMatch = withHash.match(SHORT_HEX_RE);
  if (shortMatch?.[1]) {
    const [r, g, b] = shortMatch[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export function findSubjectColorPreset(
  hex: string | null | undefined
): SubjectColorPreset | null {
  const normalized = normalizeSubjectHexColor(hex);
  if (!normalized) return null;
  return (
    SUBJECT_COLOR_PRESETS.find((preset) => preset.hex === normalized) ?? null
  );
}

export function getSubjectColorLabel(hex: string | null | undefined): string {
  const normalized = normalizeSubjectHexColor(hex);
  if (!normalized) return "Default";
  return findSubjectColorPreset(normalized)?.name ?? normalized;
}

/**
 * Returns refined light/dark-compatible inline CSS styles for a colored subject
 * card or hero surface using `color-mix`, preserving crisp foreground legibility
 * without clashing against cover photography.
 */
export function getSubjectCardSurfaceStyle(
  hex: string | null | undefined,
  hasCover: boolean
): React.CSSProperties | undefined {
  const normalized = normalizeSubjectHexColor(hex);
  if (!normalized || hasCover) return undefined;
  return {
    borderColor: `color-mix(in srgb, ${normalized} 32%, var(--border))`,
    backgroundImage: `linear-gradient(155deg, color-mix(in srgb, ${normalized} 12%, var(--card)) 0%, color-mix(in srgb, ${normalized} 4%, var(--card)) 58%, var(--card) 100%)`,
  };
}

export function getSubjectBadgeTintStyle(
  hex: string | null | undefined,
  hasCover: boolean
): React.CSSProperties | undefined {
  const normalized = normalizeSubjectHexColor(hex);
  if (!normalized || hasCover) return undefined;
  return {
    borderColor: `color-mix(in srgb, ${normalized} 34%, transparent)`,
    backgroundColor: `color-mix(in srgb, ${normalized} 14%, transparent)`,
    color: `color-mix(in srgb, ${normalized} 84%, var(--foreground))`,
  };
}
