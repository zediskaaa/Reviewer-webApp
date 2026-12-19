/**
 * Pure, deterministic scroll-spy calculation for the public folionz landing page.
 * Zero DOM globals, zero external dependencies — fully unit-testable.
 */

export const LANDING_NAV_SECTIONS = [
  { id: "features", label: "Features" },
  { id: "experience", label: "Try it" },
  { id: "about", label: "How to start" },
  { id: "download", label: "Download" },
] as const;

export type LandingSectionId = (typeof LANDING_NAV_SECTIONS)[number]["id"];

export interface SectionPositionMetric {
  id: LandingSectionId;
  /** Document-relative top coordinate of the section (in px) */
  top: number;
}

export interface ActiveSectionInput {
  scrollY: number;
  viewportHeight: number;
  documentHeight: number;
  headerHeight: number;
  sections: readonly SectionPositionMetric[];
}

/**
 * Resolves which landing navigation tab corresponds to the user's current scroll
 * position without flickering between adjacent sections:
 *
 * - Returns `null` while the user is cleanly within the top Hero region.
 * - Activates the last section whose top has crossed the sticky-header reading line.
 * - Activates the final section once the user reaches the bottom of the page
 *   (ensuring short bottom sections like `#about` always highlight accurately).
 */
export function resolveActiveLandingSection({
  scrollY,
  viewportHeight,
  documentHeight,
  headerHeight,
  sections,
}: ActiveSectionInput): LandingSectionId | null {
  if (sections.length === 0) return null;

  const sorted = [...sections].sort((a, b) => a.top - b.top);
  const leadPx = Math.round(Math.min(220, Math.max(96, viewportHeight * 0.24)));
  const activationY = scrollY + headerHeight + leadPx;

  const first = sorted[0]!;
  // Stay clear while near top of Hero before entering the first content section
  if (scrollY < 48 && activationY < first.top) {
    return null;
  }
  if (activationY < first.top) {
    return null;
  }

  // If the user has reached the very bottom of the page, highlight the final section
  const maxScroll = Math.max(0, documentHeight - viewportHeight);
  if (maxScroll > 0 && scrollY >= maxScroll - 32) {
    return sorted[sorted.length - 1]!.id;
  }

  let active: LandingSectionId = first.id;
  for (const section of sorted) {
    if (section.top <= activationY) {
      active = section.id;
    } else {
      break;
    }
  }

  return active;
}
