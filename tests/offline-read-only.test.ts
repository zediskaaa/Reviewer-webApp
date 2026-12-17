import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const { createReviewer } = vi.hoisted(() => ({
  createReviewer: vi.fn(async () => ({ ok: true as const, data: { id: "r1" } })),
}));

vi.mock("@/features/study/actions", () => {
  const ok = async () => ({ ok: true as const, data: undefined });
  return {
    createReviewerAction: createReviewer,
    createSubjectAction: ok,
    updateSubjectAction: ok,
    deleteSubjectAction: ok,
    createTopicAction: ok,
    updateTopicAction: ok,
    deleteTopicAction: ok,
    updateReviewerAction: ok,
    deleteReviewerAction: ok,
    createQuestionAction: ok,
    updateQuestionAction: ok,
    deleteQuestionAction: ok,
    duplicateQuestionAction: ok,
    bulkDeleteQuestionsAction: ok,
    bulkImportQuestionsAction: ok,
    createFlashcardAction: ok,
    updateFlashcardAction: ok,
  };
});

import { createReviewerAction } from "@/lib/offline/study-actions";
import { OFFLINE_EDIT_MESSAGE, getFriendlyErrorMessage } from "@/lib/ui/errors";

function setOnline(value: boolean) {
  vi.stubGlobal("navigator", { onLine: value });
}

describe("offline mode is read-only", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    createReviewer.mockClear();
  });

  it("refuses edits offline without calling the server", async () => {
    setOnline(false);
    const res = await createReviewerAction({} as never);
    expect(res).toEqual({ ok: false, error: OFFLINE_EDIT_MESSAGE });
    expect(createReviewer).not.toHaveBeenCalled();
  });

  it("passes edits through online", async () => {
    setOnline(true);
    const res = await createReviewerAction({} as never);
    expect(res.ok).toBe(true);
    expect(createReviewer).toHaveBeenCalledTimes(1);
  });

  it("keeps the offline message instead of the generic connection one", () => {
    expect(getFriendlyErrorMessage(OFFLINE_EDIT_MESSAGE)).toBe(OFFLINE_EDIT_MESSAGE);
    expect(getFriendlyErrorMessage("Failed to fetch")).toMatch(/Connection interrupted/);
  });
});

describe("editing controls are hidden offline", () => {
  const read = (p: string) => readFileSync(p, "utf8");

  it("hides marked controls while html[data-offline] is set", () => {
    expect(read("app/globals.css")).toMatch(
      /html\[data-offline\] \[data-requires-online\]\s*\{\s*display: none !important;/
    );
    expect(read("components/ui/network-status-banner.tsx")).toContain(
      'toggleAttribute("data-offline", !isOnline)'
    );
  });

  it.each([
    "app/(workspace)/subjects/page.tsx",
    "app/(workspace)/subjects/[subjectId]/page.tsx",
    "app/(workspace)/subjects/[subjectId]/topics/[topicId]/page.tsx",
    "app/(workspace)/reviewers/page.tsx",
    "app/(workspace)/reviewers/[reviewerId]/page.tsx",
    "components/subjects/subject-card.tsx",
    "components/flashcards/flashcard-studio.tsx",
    "components/dashboard/overview-bento.tsx",
    "components/layout/sidebar.tsx",
    "components/layout/floating-navigation-dock.tsx",
  ])("%s marks its editing controls", (file) => {
    expect(read(file)).toContain("data-requires-online");
  });
});
