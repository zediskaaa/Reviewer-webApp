import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");

function readWorkspaceFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("informational vs interactive UI integrity regressions", () => {
  it("renders Top subjects by coverage in Study Insights as purely informational non-interactive rows", () => {
    const source = readWorkspaceFile("components/dashboard/overview-bento.tsx");
    const marker = "Top subjects by coverage";
    const start = source.indexOf(marker);
    expect(start).toBeGreaterThan(-1);

    const section = source.slice(start, source.indexOf("</AdaptiveSheet>", start));
    expect(section).toContain("studyInsights.topSubjects.map");
    expect(section).toContain("{s.name}");
    expect(section).toContain("{s.reviewers}");
    expect(section).toContain("{s.questions}");

    // Must never render links, buttons, click handlers, pointer cursors, chevrons, or hover/active button styling
    expect(section).not.toMatch(/<Link\b|<a\b|<button\b|role="button"|onClick=/);
    expect(section).not.toMatch(/cursor-pointer|hover:|active:|ChevronRight|ArrowRight/);
  });

  it("does not apply clickable card hover styling to tombstoned removed-reviewer bookmark cards", () => {
    const source = readWorkspaceFile("app/(workspace)/bookmarks/page.tsx");
    const cardMatch = source.match(
      /<Card\s+key=\{entry\.reviewerId\}[\s\S]*?<\/CardContent>/
    );
    expect(cardMatch).not.toBeNull();
    const cardBlock = cardMatch![0];

    // Base Card classes must NOT include hover:border-border-strong unconditionally
    expect(cardBlock).toMatch(
      /className=\{cn\(\s*"relative isolate overflow-hidden",\s*reviewer &&\s*"group cursor-pointer transition-colors duration-150 hover:border-border-strong/
    );
  });

  it("disables card-body click/button semantics and hover tint on Image Occlusion cards in FlashcardStudio", () => {
    const source = readWorkspaceFile("components/flashcards/flashcard-studio.tsx");
    expect(source).toContain(
      'role={currentUnit.kind !== "occlusion" ? "button" : undefined}'
    );
    expect(source).toContain(
      'tabIndex={currentUnit.kind !== "occlusion" ? 0 : undefined}'
    );
    expect(source).toContain(
      'onClick={\n                    currentUnit.kind !== "occlusion" ? toggleReveal : undefined\n                  }'
    );
    expect(source).toContain(
      'currentUnit.kind !== "occlusion" &&\n                      "transition-colors duration-150 hover:bg-surface-subtle/25'
    );
  });

  it("renders read-only RichTextViewer checklists without clickable cursor or pointer interaction", () => {
    const viewer = readWorkspaceFile("components/editor/rich-text-viewer.tsx");
    const css = readWorkspaceFile("app/globals.css");

    expect(viewer).toContain('data-readonly="true"');
    expect(viewer).toContain("tabIndex={-1}");
    expect(viewer).toContain('aria-disabled="true"');
    expect(css).toMatch(
      /\.reviewer-prose\[data-readonly="true"\]\s+ul\[data-type="taskList"\]\s+li\s*>\s*label input\[type="checkbox"\][\s\S]*?cursor:\s*default;[\s\S]*?pointer-events:\s*none;/
    );
  });

  it("suppresses hover styles on locked Practice Mode options in QuestionInput", () => {
    const source = readWorkspaceFile("components/quiz/question-input.tsx");
    const guardedMatches = source.match(
      /!disabled &&\s*"hover:border-border-strong hover:bg-surface-subtle"/g
    );
    // Multiple choice, True/False, and Modified True/False all guard unselected hover styling
    expect(guardedMatches?.length).toBe(3);
  });

  it("keeps the static Landing feature showcase cards free of interactive cues", () => {
    const source = readWorkspaceFile("components/landing/feature-showcases.tsx");
    expect(source).toContain("<article");
    expect(source).not.toMatch(
      /<button|<Button|onClick|role="button"|tabIndex|cursor-pointer|hover:/
    );
  });

  it("avoids button semantics on non-interactive StudyImageFigure and ImageOcclusionViewer instances", () => {
    const figure = readWorkspaceFile("components/editor/study-image-figure.tsx");
    const occlusion = readWorkspaceFile("components/flashcards/image-occlusion-viewer.tsx");

    expect(figure).not.toContain("disabled={!interactive}");
    expect(occlusion).not.toContain("disabled={!interactive}");
    expect(occlusion).toContain("if (!interactive)");
  });

  it("suppresses hover and pointer-cursor cues on disabled ConfigRow, AdaptiveMultiSelect, SoundSettingsCard, and form inputs", () => {
    const configRow = readWorkspaceFile("components/ui/config-row.tsx");
    const multiSelect = readWorkspaceFile("components/ui/adaptive-multi-select.tsx");
    const soundCard = readWorkspaceFile("components/settings/sound-settings-card.tsx");
    const input = readWorkspaceFile("components/ui/input.tsx");
    const textarea = readWorkspaceFile("components/ui/textarea.tsx");
    const select = readWorkspaceFile("components/ui/select.tsx");

    expect(configRow).toContain('!disabled && "group-hover:text-foreground"');
    expect(configRow).toContain(
      '!disabled &&\n                  "group-hover:translate-x-0.5 group-hover:text-foreground"'
    );
    expect(multiSelect).toContain("const isTriggerDisabled = disabled || options.length === 0;");
    expect(soundCard).toContain('prefs.enabled ? "cursor-pointer" : "cursor-not-allowed"');
    expect(input).toContain("enabled:hover:border-border-strong");
    expect(textarea).toContain("enabled:hover:border-border-strong");
    expect(select).toContain("enabled:hover:border-border-strong");
  });

  it("detaches back-navigation sentinels before legitimate link navigation inside overlays", () => {
    const dock = readWorkspaceFile("components/layout/floating-navigation-dock.tsx");
    const reviewerPage = readWorkspaceFile(
      "app/(workspace)/reviewers/[reviewerId]/page.tsx"
    );
    const backHook = readWorkspaceFile("hooks/use-back-navigation-layer.ts");

    expect(backHook).toContain("currentState?.__folionzLayerId !== layerId");
    expect(backHook).toContain("export function detachBackNavigationSentinels");
    expect(dock).toContain("detachBackNavigationSentinels()");
    expect(reviewerPage).toContain("detachBackNavigationSentinels()");
  });
});
