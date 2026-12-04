import { describe, expect, it, vi } from "vitest";
import {
  areRichTextDocsEqual,
  buildFieldDiscardPrompt,
  buildLocalDraftKey,
  clearLocalDraft,
  cloneRichTextDoc,
  createFieldEditSession,
  hasFieldSessionChanges,
  readLocalDraft,
  resolveLocalDraftStatus,
  writeLocalDraft,
} from "@/lib/editor/draft-manager";
import {
  BackNavigationStack,
  type HistoryAdapter,
} from "@/hooks/use-back-navigation-layer";
import { EMPTY_RICH_TEXT_DOC } from "@/lib/rich-text/schema";
import type { RichTextDoc } from "@/types/database";

function makeDoc(text: string): RichTextDoc {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
}

function createFakeHistory() {
  const entries: string[] = ["base:/flashcards"];
  let index = 0;

  let stackRef: BackNavigationStack | null = null;

  const adapter: HistoryAdapter = {
    pushSentinel: (layerId: string) => {
      entries.splice(index + 1);
      entries.push(`sentinel:${layerId}`);
      index = entries.length - 1;
    },
    popSentinel: () => {
      if (index > 0) {
        index -= 1;
        // Simulate browser firing asynchronous/synchronous popstate on history.back()
        stackRef?.handlePopState();
      }
    },
  };

  const stack = new BackNavigationStack(adapter);
  stackRef = stack;

  const simulateDeviceBack = () => {
    if (index > 0) {
      index -= 1;
    }
    return stack.handlePopState();
  };

  return {
    stack,
    simulateDeviceBack,
    getHistoryIndex: () => index,
    getHistoryEntries: () => [...entries],
    getCurrentEntry: () => entries[index],
  };
}

describe("rich-text draft isolation & snapshot helpers", () => {
  it("deeply clones documents so live edits never mutate pre-session snapshots", () => {
    const initial = makeDoc("What is a computer network?");
    const snapshot = cloneRichTextDoc(initial);

    // Mutate original nested content aggressively
    const firstNode = initial.content[0] as {
      content?: Array<{ text?: string }>;
    };
    if (firstNode.content?.[0]) {
      firstNode.content[0].text = "Mutated live text";
    }

    expect(snapshot).toEqual(makeDoc("What is a computer network?"));
    expect(areRichTextDocsEqual(snapshot, initial)).toBe(false);
  });

  it("treats visually empty documents as equal to avoid spurious discard prompts", () => {
    const emptyParagraphs: RichTextDoc = {
      type: "doc",
      content: [{ type: "paragraph" }, { type: "paragraph" }],
    };
    const whitespaceOnly: RichTextDoc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "   " }] }],
    };

    expect(areRichTextDocsEqual(EMPTY_RICH_TEXT_DOC, emptyParagraphs)).toBe(true);
    expect(areRichTextDocsEqual(EMPTY_RICH_TEXT_DOC, whitespaceOnly)).toBe(true);
    expect(areRichTextDocsEqual(null, undefined)).toBe(true);
  });

  it("detects formatting and embedded image changes as meaningful edits", () => {
    const plain = makeDoc("TCP/IP");
    const bolded: RichTextDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "TCP/IP", marks: [{ type: "bold" }] }],
        },
      ],
    };
    const withImage: RichTextDoc = {
      type: "doc",
      content: [
        {
          type: "studyImage",
          attrs: {
            imageId: "11111111-1111-4111-8111-111111111111",
            widthPercent: 100,
            align: "center",
            caption: "",
            alt: "",
          },
        },
      ],
    };

    expect(areRichTextDocsEqual(plain, bolded)).toBe(false);
    expect(areRichTextDocsEqual(EMPTY_RICH_TEXT_DOC, withImage)).toBe(false);
  });
});

describe("nested field editing sessions preserve parent draft state", () => {
  it("discards ONLY unconfirmed Back edits while keeping Front and other flashcard fields intact", () => {
    // Parent flashcard draft already has Front, Topic, and Tags completed
    const parentDraft = {
      topicId: "topic-networking",
      cardType: "flashcard_basic" as const,
      frontDoc: makeDoc("What is a computer network?"),
      backDoc: EMPTY_RICH_TEXT_DOC,
      tags: ["networking", "midterm"],
      reversible: true,
    };

    // Enter Back field editor -> snapshot captured independently
    const backSession = createFieldEditSession({
      field: "back",
      label: "Back",
      currentDoc: parentDraft.backDoc,
      preserveHint: "Your Front content and other flashcard details will be kept.",
    });

    // No changes yet -> Back exits immediately without prompt
    expect(hasFieldSessionChanges(backSession, parentDraft.backDoc)).toBe(false);

    // User types unconfirmed Back edits
    const editedBack = makeDoc("Temporary draft answer");
    parentDraft.backDoc = editedBack;
    expect(hasFieldSessionChanges(backSession, parentDraft.backDoc)).toBe(true);

    // Context-aware confirmation strictly scoped to Back
    const prompt = buildFieldDiscardPrompt(backSession);
    expect(prompt).toEqual({
      title: "Discard changes to Back?",
      description: "Your Front content and other flashcard details will be kept.",
      cancelLabel: "Keep editing",
      confirmLabel: "Discard changes",
    });

    // User chooses "Discard changes" -> restore ONLY Back snapshot
    parentDraft.backDoc = cloneRichTextDoc(backSession.snapshot);

    expect(areRichTextDocsEqual(parentDraft.backDoc, EMPTY_RICH_TEXT_DOC)).toBe(true);
    expect(parentDraft.frontDoc).toEqual(makeDoc("What is a computer network?"));
    expect(parentDraft.topicId).toBe("topic-networking");
    expect(parentDraft.tags).toEqual(["networking", "midterm"]);
    expect(parentDraft.reversible).toBe(true);
  });

  it("restores a previously committed Back value (not empty) when a later Back edit is discarded", () => {
    let backDoc = makeDoc("A group of interconnected devices.");

    // Re-enter Back with existing committed content
    const session = createFieldEditSession({
      field: "back",
      label: "Back",
      currentDoc: backDoc,
      preserveHint: "Your Front content and other flashcard details will be kept.",
    });

    // User modifies Back, then cancels and confirms Discard
    backDoc = makeDoc("Accidental overwrite");
    expect(hasFieldSessionChanges(session, backDoc)).toBe(true);

    backDoc = cloneRichTextDoc(session.snapshot);
    expect(backDoc).toEqual(makeDoc("A group of interconnected devices."));
  });

  it("generates accurate field-specific discard prompts across Reviewer and Quiz editors", () => {
    const reviewerSession = createFieldEditSession({
      field: "notes",
      label: "Reviewer notes",
      currentDoc: EMPTY_RICH_TEXT_DOC,
      preserveHint: "Your reviewer title, topic, and tags will be kept.",
    });
    const questionSession = createFieldEditSession({
      field: "question",
      label: "Question",
      currentDoc: EMPTY_RICH_TEXT_DOC,
      preserveHint: "Your answer choices, topic, and other question details will be kept.",
    });
    const explanationSession = createFieldEditSession({
      field: "explanation",
      label: "Explanation",
      currentDoc: EMPTY_RICH_TEXT_DOC,
      preserveHint: "Your question prompt, answer choices, and topic will be kept.",
    });

    expect(buildFieldDiscardPrompt(reviewerSession).title).toBe(
      "Discard changes to Reviewer notes?"
    );
    expect(buildFieldDiscardPrompt(questionSession).title).toBe(
      "Discard changes to Question?"
    );
    expect(buildFieldDiscardPrompt(explanationSession).title).toBe(
      "Discard changes to Explanation?"
    );
  });
});

describe("isolated client-side draft storage keys", () => {
  it("isolates draft keys across entity kind, user ID, and item ID", () => {
    const fcNew = buildLocalDraftKey("flashcard", "user-a", null);
    const fcEdit = buildLocalDraftKey("flashcard", "user-a", "card-123");
    const fcOtherUser = buildLocalDraftKey("flashcard", "user-b", null);
    const reviewerNew = buildLocalDraftKey("reviewer", "user-a", null);
    const questionNew = buildLocalDraftKey("question", "user-a", null);

    expect(fcNew).toBe("folio:draft:flashcard:v2:user-a:new");
    expect(fcEdit).toBe("folio:draft:flashcard:v2:user-a:card-123");
    expect(reviewerNew).toBe("folio:draft:reviewer:v2:user-a:new");
    expect(questionNew).toBe("folio:draft:question:v2:user-a:new");
    expect(new Set([fcNew, fcEdit, fcOtherUser, reviewerNew, questionNew]).size).toBe(5);
  });

  it("safely no-ops when window/localStorage is unavailable", () => {
    const key = buildLocalDraftKey("flashcard", "ssr-user");
    expect(writeLocalDraft(key, { hello: "world" })).toBe(false);
    expect(readLocalDraft(key, () => ({ hello: "world" }))).toBeNull();
    expect(() => clearLocalDraft(key)).not.toThrow();
  });
});

describe("BackNavigationStack layered LIFO navigation without loops or duplicate entries", () => {
  it("unwinds nested ImagePicker -> MoreFormatting -> BackEditor -> ParentModal one level at a time", () => {
    const history = createFakeHistory();
    const events: string[] = [];

    let parentDiscardOpen = false;
    let fieldDiscardOpen = false;
    let backHasChanges = true;

    // Layer 1: Parent Flashcard modal opens
    history.stack.register("parent-modal", () => {
      if (parentDiscardOpen) {
        parentDiscardOpen = false;
        events.push("parent:dismiss-confirm");
        return "stay";
      }
      parentDiscardOpen = true;
      events.push("parent:open-confirm");
      return "stay";
    });

    // Layer 2: Nested Back field editor opens
    history.stack.register("back-field", () => {
      if (fieldDiscardOpen) {
        fieldDiscardOpen = false;
        events.push("back:dismiss-confirm");
        return "stay";
      }
      if (backHasChanges) {
        fieldDiscardOpen = true;
        events.push("back:open-confirm");
        return "stay";
      }
      events.push("back:close-clean");
      return "close";
    });

    // Layer 3: More Formatting panel opens
    history.stack.register("more-formatting", () => {
      events.push("more:close");
      return "close";
    });

    // Layer 4: Nested Image Picker opens
    history.stack.register("image-picker", () => {
      events.push("picker:close");
      return "close";
    });

    expect(history.stack.depth).toBe(4);
    expect(history.getHistoryIndex()).toBe(4);

    // Back #1: closes ONLY Image Picker
    expect(history.simulateDeviceBack()).toBe(true);
    expect(events).toEqual(["picker:close"]);
    expect(history.stack.depth).toBe(3);

    // Back #2: closes ONLY More Formatting
    expect(history.simulateDeviceBack()).toBe(true);
    expect(events).toEqual(["picker:close", "more:close"]);
    expect(history.stack.depth).toBe(2);

    // Back #3: Back field editor has changes -> opens ONLY field discard confirm & stays armed
    expect(history.simulateDeviceBack()).toBe(true);
    expect(events).toEqual(["picker:close", "more:close", "back:open-confirm"]);
    expect(fieldDiscardOpen).toBe(true);
    expect(parentDiscardOpen).toBe(false);
    expect(history.stack.depth).toBe(2);
    expect(history.getHistoryIndex()).toBe(2);

    // Back #4: pressing Back while field confirm is open dismisses confirm ("Keep editing")
    expect(history.simulateDeviceBack()).toBe(true);
    expect(fieldDiscardOpen).toBe(false);
    expect(parentDiscardOpen).toBe(false);
    expect(history.stack.depth).toBe(2);

    // User clicks "Discard changes" or "Done" programmatically -> unregisters Back layer cleanly
    backHasChanges = false;
    history.stack.unregister("back-field");
    expect(history.stack.depth).toBe(1);
    expect(history.getHistoryIndex()).toBe(1);
    // Parent modal must NOT have fired during programmatic Back cleanup!
    expect(parentDiscardOpen).toBe(false);

    // Back #5: now on parent Flashcard form -> Back intercepts parent modal
    expect(history.simulateDeviceBack()).toBe(true);
    expect(parentDiscardOpen).toBe(true);
    expect(history.stack.depth).toBe(1);

    // User clicks "Discard flashcard" programmatically -> unregisters parent layer cleanly
    history.stack.unregister("parent-modal");
    expect(history.stack.depth).toBe(0);
    expect(history.getHistoryIndex()).toBe(0);
    expect(history.getCurrentEntry()).toBe("base:/flashcards");
  });

  it("prevents duplicate history entries on re-registration and supports rapid consecutive Back presses", () => {
    const history = createFakeHistory();
    const closed: string[] = [];

    history.stack.register("modal", () => {
      closed.push("modal");
      return "close";
    });
    // Re-registering same ID updates handler without pushing another sentinel
    history.stack.register("modal", () => {
      closed.push("modal-updated");
      return "close";
    });
    expect(history.getHistoryIndex()).toBe(1);

    history.stack.register("focus-mode", () => {
      closed.push("focus-mode");
      return "close";
    });
    expect(history.getHistoryIndex()).toBe(2);

    // Rapid Back #1 and Back #2 before React effect cleanup calls unregister()
    history.simulateDeviceBack();
    history.simulateDeviceBack();

    expect(closed).toEqual(["focus-mode", "modal-updated"]);
    expect(history.stack.depth).toBe(0);
    expect(history.getHistoryIndex()).toBe(0);

    // Subsequent late React effect cleanups must be safe no-ops (never pop past base)
    history.stack.unregister("focus-mode");
    history.stack.unregister("modal");
    expect(history.getHistoryIndex()).toBe(0);
    expect(history.getCurrentEntry()).toBe("base:/flashcards");
  });

  it("performs zero network requests across all draft, snapshot, cancellation, and back-stack operations", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    try {
      const history = createFakeHistory();
      const frontDoc = makeDoc("OSI Model");
      const session = createFieldEditSession({
        field: "back",
        label: "Back",
        currentDoc: EMPTY_RICH_TEXT_DOC,
        preserveHint: "Your Front content and other flashcard details will be kept.",
      });

      history.stack.register("flashcard", () => "stay");
      history.stack.register("back", () => "stay");

      const dirtyBack = makeDoc("7 layers");
      expect(hasFieldSessionChanges(session, dirtyBack)).toBe(true);
      expect(buildFieldDiscardPrompt(session).title).toBe("Discard changes to Back?");

      // Cancel Back & restore snapshot
      const restoredBack = cloneRichTextDoc(session.snapshot);
      expect(areRichTextDocsEqual(restoredBack, EMPTY_RICH_TEXT_DOC)).toBe(true);
      expect(frontDoc).toEqual(makeDoc("OSI Model"));

      history.simulateDeviceBack();
      history.stack.unregister("back");
      history.stack.unregister("flashcard");

      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("stays synchronized when pushSentinel is blocked and unwinds nested confirmation dialogs in LIFO order", () => {
    let popCalls = 0;
    const blockedStack = new BackNavigationStack({
      pushSentinel: () => false,
      popSentinel: () => {
        popCalls += 1;
        return true;
      },
    });

    blockedStack.register("sheet", () => "close");
    expect(blockedStack.depth).toBe(1);
    blockedStack.unregister("sheet");
    expect(blockedStack.depth).toBe(0);
    // Must not call popSentinel or increment pendingInternalPops for a sentinel that was never pushed
    expect(popCalls).toBe(0);

    // Nested ConfirmDialog over a field editor: Back dismisses ConfirmDialog first unless pending
    const history = createFakeHistory();
    let confirmPending = true;
    let confirmOpen = true;
    let fieldClosed = false;

    history.stack.register("field-editor", () => {
      fieldClosed = true;
      return "close";
    });
    history.stack.register("confirm-dialog", () => {
      if (confirmPending) return "stay";
      confirmOpen = false;
      return "close";
    });

    // While pending, Back stays on ConfirmDialog and does not close field editor
    expect(history.simulateDeviceBack()).toBe(true);
    expect(confirmOpen).toBe(true);
    expect(fieldClosed).toBe(false);
    expect(history.stack.depth).toBe(2);

    // Once not pending, Back closes ONLY ConfirmDialog first
    confirmPending = false;
    expect(history.simulateDeviceBack()).toBe(true);
    expect(confirmOpen).toBe(false);
    expect(fieldClosed).toBe(false);
    expect(history.stack.depth).toBe(1);

    // Next Back closes the underlying field editor
    expect(history.simulateDeviceBack()).toBe(true);
    expect(fieldClosed).toBe(true);
    expect(history.stack.depth).toBe(0);
  });

  it("passes layerId to popSentinel and never reverses forward navigation when sentinels are detached or superseded", () => {
    const poppedLayerIds: Array<string | undefined> = [];
    let activeHistoryLayerId: string | null = null;

    const stack = new BackNavigationStack({
      pushSentinel: (layerId) => {
        activeHistoryLayerId = layerId;
        return true;
      },
      popSentinel: (layerId) => {
        poppedLayerIds.push(layerId);
        // Simulate real browser history check: only pop if sentinel is still top
        if (layerId && activeHistoryLayerId !== layerId) {
          return false;
        }
        activeHistoryLayerId = null;
        return true;
      },
    });

    // Case 1: Forward hash/route navigation moved history past the sentinel before unregister
    stack.register("toc-sheet", () => "close");
    expect(activeHistoryLayerId).toBe("toc-sheet");
    activeHistoryLayerId = null; // browser navigated to #section-2
    stack.unregister("toc-sheet");
    expect(poppedLayerIds).toEqual(["toc-sheet"]);
    expect(stack.depth).toBe(0);
    // Subsequent genuine Back event is NOT swallowed by a leaked pendingInternalPops counter
    let reopenedClosed = false;
    stack.register("next-sheet", () => {
      reopenedClosed = true;
      return "close";
    });
    expect(stack.handlePopState()).toBe(true);
    expect(reopenedClosed).toBe(true);

    // Case 2: Explicit detachAllSentinels() right before a <Link> navigation skips popSentinel altogether
    poppedLayerIds.length = 0;
    stack.register("more-menu", () => "close");
    stack.detachAllSentinels();
    stack.unregister("more-menu");
    expect(poppedLayerIds).toEqual([]);
    expect(stack.depth).toBe(0);
  });
});

describe("resolveLocalDraftStatus truthful state machine", () => {
  it("reports idle when clean and never reports saved unless latest hash actually succeeded", () => {
    expect(
      resolveLocalDraftStatus({
        isDirty: false,
        currentHash: "hash-1",
        savedHash: "hash-1",
        failedHash: null,
      })
    ).toBe("idle");

    // Dirty before debounced localStorage write finishes -> saving
    expect(
      resolveLocalDraftStatus({
        isDirty: true,
        currentHash: "hash-1",
        savedHash: null,
        failedHash: null,
      })
    ).toBe("saving");

    // Local write succeeded -> saved
    expect(
      resolveLocalDraftStatus({
        isDirty: true,
        currentHash: "hash-1",
        savedHash: "hash-1",
        failedHash: null,
      })
    ).toBe("saved");

    // User types new edits -> immediately transitions back to saving
    expect(
      resolveLocalDraftStatus({
        isDirty: true,
        currentHash: "hash-2",
        savedHash: "hash-1",
        failedHash: null,
      })
    ).toBe("saving");

    // Storage write failed (e.g. quota exceeded) -> error (never falsely saved)
    expect(
      resolveLocalDraftStatus({
        isDirty: true,
        currentHash: "hash-2",
        savedHash: "hash-1",
        failedHash: "hash-2",
      })
    ).toBe("error");
  });
});
