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

/** 12 balanced quick-pick accents for one-tap selection beneath the interactive color picker */
export const SUBJECT_QUICK_SWATCHES: readonly SubjectColorPreset[] = [
  { hex: "#DC2626", name: "Crimson", family: "Reds & Corals" },
  { hex: "#E11D48", name: "Rose", family: "Reds & Corals" },
  { hex: "#EA580C", name: "Ember", family: "Oranges & Golds" },
  { hex: "#D97706", name: "Amber", family: "Oranges & Golds" },
  { hex: "#65A30D", name: "Sage", family: "Greens & Teals" },
  { hex: "#059669", name: "Emerald", family: "Greens & Teals" },
  { hex: "#0D9488", name: "Teal", family: "Greens & Teals" },
  { hex: "#0284C7", name: "Sky", family: "Blues & Cyans" },
  { hex: "#2563EB", name: "Cobalt", family: "Blues & Cyans" },
  { hex: "#5B3FD6", name: "Folionz Violet", family: "Purples & Pinks" },
  { hex: "#9333EA", name: "Orchid", family: "Purples & Pinks" },
  { hex: "#475569", name: "Steel", family: "Neutrals & Earth" },
];

export interface HsvColor {
  /** Hue 0..360 */
  h: number;
  /** Saturation 0..100 */
  s: number;
  /** Value (Brightness) 0..100 */
  v: number;
}

export function hexToHsv(hex: string): HsvColor {
  const normalized = normalizeSubjectHexColor(hex) ?? "#5B3FD6";
  const r = parseInt(normalized.slice(1, 3), 16) / 255;
  const g = parseInt(normalized.slice(3, 5), 16) / 255;
  const b = parseInt(normalized.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) {
      h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    } else if (max === g) {
      h = ((b - r) / d + 2) * 60;
    } else {
      h = ((r - g) / d + 4) * 60;
    }
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return {
    h: Math.round(h) % 360,
    s: Math.round(s),
    v: Math.round(v),
  };
}

export function hsvToHex({ h, s, v }: HsvColor): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const val = Math.max(0, Math.min(100, v)) / 100;

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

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

/** Strongest chroma a tinted card may use; brighter picks are calmed to this. */
const MAX_TINT_CHROMA = 0.13;

/** Hue (degrees) and chroma of a hex color in OKLCH, where hues look evenly strong. */
function hexToOklchHue(hex: string): { hue: number; chroma: number } {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  return {
    hue: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
    chroma: Math.hypot(a, bb),
  };
}

/**
 * Inputs for the `.subject-tint` card surface in globals.css. Only the hue and a
 * capped chroma are passed on: each theme sets its own lightness, so any color,
 * however bright or dark, stays soft and keeps the text readable.
 * Returns undefined when there is no color, or when a cover photo is shown instead.
 */
export function getSubjectTintStyle(
  hex: string | null | undefined,
  hasCover: boolean
): React.CSSProperties | undefined {
  const normalized = normalizeSubjectHexColor(hex);
  if (!normalized || hasCover) return undefined;
  const { hue, chroma } = hexToOklchHue(normalized);
  return {
    "--subject-hue": hue.toFixed(1),
    "--subject-chroma": Math.min(chroma, MAX_TINT_CHROMA).toFixed(4),
  } as React.CSSProperties;
}
