import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";
import {
  HideStudyMetaExtension,
  createFolioExtensions,
} from "@/lib/editor/extensions";

const META = "Type: Definition · Difficulty: Easy · Source: Module 1, slide 3";
const schema = getSchema(createFolioExtensions({ hideStudyMeta: true }));
const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Answer: A" }] },
    {
      type: "paragraph",
      content: [{ type: "text", text: META, marks: [{ type: "italic" }] }],
    },
    { type: "paragraph", content: [{ type: "text", text: "Source: my notes" }] },
  ],
});
const plugins = HideStudyMetaExtension.config.addProseMirrorPlugins!.call(
  {} as never
);
const metaStart = doc.child(0).nodeSize;

function hiddenStarts(state: EditorState): number[] {
  const set = plugins[0]!.props.decorations!.call(
    plugins[0]!,
    state
  ) as DecorationSet;
  return set.find().map((decoration) => decoration.from);
}

describe("study-meta lines in the notes editor", () => {
  const state = EditorState.create({ doc, plugins });

  it("hides only the generated line and keeps it in the document", () => {
    expect(hiddenStarts(state)).toEqual([metaStart]);
    expect(state.doc.textContent).toContain(META);
  });

  it("shows the line while the cursor is inside it", () => {
    const inside = state.apply(
      state.tr.setSelection(TextSelection.create(state.doc, metaStart + 3))
    );
    expect(hiddenStarts(inside)).toEqual([]);
  });
});
