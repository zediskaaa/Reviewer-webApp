import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");

function readWorkspaceFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("editor overlay & context hook stability regressions", () => {
  it("AdaptiveEditorToolbar unmount cleanup depends only on stable setOverflowSheetOpen, never on [ctx]", () => {
    const source = readWorkspaceFile(
      "components/editor/adaptive-editor-toolbar.tsx"
    );

    // Regression guard for the reported critical bug where `[ctx]` caused the
    // cleanup effect to fire immediately when `setOverflowSheetOpen(true)` updated context.
    expect(source).not.toMatch(/\[\s*ctx\s*\]/);
    expect(source).not.toMatch(/\[\s*ctx\s*,/);
    expect(source).toMatch(/setOverflowSheetOpen\?\.\(false\);[\s\S]*?\}, \[setOverflowSheetOpen\]\);/);
  });

  it("useSuppressFloatingDock depends on stable setSourceSuppressed rather than volatile FloatingDockContext object", () => {
    const source = readWorkspaceFile(
      "components/providers/workspace-provider.tsx"
    );

    expect(source).not.toMatch(/\[\s*ctx\s*,\s*id\s*,\s*suppressed\s*\]/);
    expect(source).toMatch(/\[\s*setSourceSuppressed\s*,\s*id\s*,\s*suppressed\s*\]/);
  });

  it("editor dialogs extract stable context callbacks instead of depending on churning activeEditorCtx", () => {
    const dialogFiles = [
      "components/flashcards/flashcard-editor-dialog.tsx",
      "components/questions/question-form-dialog.tsx",
      "components/reviewers/reviewer-editor-dialog.tsx",
    ];

    for (const file of dialogFiles) {
      const source = readWorkspaceFile(file);
      expect(source).not.toMatch(/\[\s*activeEditorCtx\s*\]/);
      expect(source).not.toMatch(/\[\s*activeEditorCtx\s*,/);
      expect(source).not.toMatch(/,\s*activeEditorCtx\s*,/);
    }
  });

  it("ActiveEditorProvider avoids impure nested setState inside setActiveEditor updaters and keeps captureSelection stable", () => {
    const source = readWorkspaceFile(
      "components/editor/active-editor-context.tsx"
    );

    expect(source).toMatch(/const activeEditorRef = React\.useRef/);
    expect(source).toMatch(
      /const captureSelection = React\.useCallback\([\s\S]*?\},\s*\[\]\s*\);/
    );
  });

  it("RichTextEditor suppresses FloatingSelectionToolbar when desktop formatting popovers are open and cleans up timers", () => {
    const source = readWorkspaceFile("components/editor/rich-text-editor.tsx");

    expect(source).toMatch(/desktopPopoverOpen/);
    expect(source).toMatch(/onPopoverOpenChange=\{setDesktopPopoverOpen\}/);
    expect(source).toMatch(/blurTimerRef/);
    expect(source).toMatch(/focusTimerRef/);
    expect(source).toMatch(/pickerFocusTimerRef/);
  });

  it("modal overlays (ConfirmDialog, StudyImageLightbox, LegalCenterDialog, AdaptiveSheet, AdaptiveMultiSelect) coordinate floating dismissal and Back navigation", () => {
    const files = [
      "components/ui/confirm-dialog.tsx",
      "components/editor/study-image-lightbox.tsx",
      "components/legal/legal-center-dialog.tsx",
      "components/ui/adaptive-sheet.tsx",
      "components/ui/adaptive-multi-select.tsx",
    ];

    for (const file of files) {
      const source = readWorkspaceFile(file);
      expect(source).toContain("useBackNavigationLayer");
      expect(source).toContain("notifyFloatingLayerOpened");
    }
  });
});
