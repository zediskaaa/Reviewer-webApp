# Antigravity Instructions: UI/UX Pro Max

These workspace instructions guide Antigravity when designing, styling, building, reviewing, or refactoring user interfaces in this project (`Reviewer webApp`).

---

## Skill Architecture & Locations

Project skills are installed in `.agents/skills/<skill-name>/SKILL.md`, with searchable design catalogs and helper scripts collocated inside each skill folder.

## Skill Routing Matrix

When addressing UI/UX requests in this workspace, activate and follow the relevant skill before generating UI code:

| Skill | Primary Focus | Triggers / Use Cases |
| :--- | :--- | :--- |
| **`ui-ux-pro-max`** | Core UI/UX intelligence & strategy | Full interface design, product styling, style recommendations (80 styles / 51 active), 194 product palettes & reasoning rules, 74 font pairings, 141 UX guidelines, 23 technology stacks |
| **`ui-styling`** | Component styling & tokens | shadcn/ui component integration, Tailwind CSS customization, responsive layout rules, dark mode theming, and micro-interactions |
| **`design-system`** | Systematic design tokens & specs | Design tokens (primitive, semantic, component), CSS variables, token architecture, and design token validation |
| **`brand`** | Visual brand identity & consistency | Brand guideline creation, brand color palettes, typography specifications, logo rules, and tone/voice frameworks |
| **`slides`** | Presentation & slide design | Pitch decks, slide layouts, copywriting formulas, and data presentation strategies |
| **`banner-design`** | Marketing & ad creatives | Hero banners, promotional ad sizes, display banners, social graphics, and layout safe zones |
| **`design`** | Multi-domain creative generation | Logo design, CIP (Corporate Identity Pack), SVG icon design, and mockup contexts |

---

## Searching Design Data

When Python 3 is available, run the bundled search script from the workspace root:

```bash
python .agents/skills/ui-ux-pro-max/scripts/search.py "<query>" --design-system -p "Reviewer WebApp"
python .agents/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain <domain> [-n <max_results>]
python .agents/skills/ui-ux-pro-max/scripts/search.py "<query>" --stack <stack>
```

If Python 3 is not installed on the machine, do not install it automatically — either ask the user first or read the CSV catalogs directly under `.agents/skills/ui-ux-pro-max/data/` (`ui-reasoning.csv`, `styles.csv`, `colors.csv`, `typography.csv`, `ux-guidelines.csv`, `products.csv`, and `stacks/*.csv`) alongside the skill's rules and checklists.

---

## UI/UX Quality Guidelines

1. **Accessibility by Default:**
   - Maintain WCAG AA minimum contrast ratio (4.5:1 for normal text, 3:1 for large text and UI components).
   - Ensure full keyboard navigation (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`) with visible, distinct `:focus-visible` outlines.
   - Include semantic HTML and appropriate ARIA attributes (`aria-label`, `aria-expanded`, `aria-hidden="true"` on decorative icons).
   - Never use emojis as structural UI icons — use crisp SVG/vector icons (such as Phosphor or Lucide/Heroicons).

2. **Responsive & Mobile-First:**
   - Design fluid layouts using CSS Grid and Flexbox across mobile (`375px`), tablet, and desktop breakpoints.
   - Avoid fixed-width elements that cause horizontal overflow.
   - Keep touch targets at least `44x44px` on touch viewports.

3. **Systematic Design Decisions:**
   - Use semantic design tokens (CSS custom properties / theme tokens for colors, spacing rhythm, radii, shadows, and typography) rather than ad-hoc hex values or magic pixel numbers.
   - Maintain clear visual hierarchy: clear heading progression (`h1` -> `h2` -> `h3`), consistent `4px`/`8px` spacing scale, and balanced whitespace.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
