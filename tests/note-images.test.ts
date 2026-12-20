import { describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { createFolioExtensions } from "@/lib/editor/extensions";
import {
  getAdjacentMoveTarget,
  moveBlock,
  typeBelowSelectedImage,
} from "@/lib/editor/block-move";
import { imageFrameWidth, imagePixelWidth, placementFromDrag, snapImageWidth } from "@/lib/images/layout";
import { sanitizeRichTextDoc } from "@/lib/rich-text/schema";

const IMAGE_ID = "11111111-2222-4333-8444-555555555555";
const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const image: JSONContent = { type: "studyImage", attrs: { imageId: IMAGE_ID, caption: "Heart" } };
const item = (text: string): JSONContent => ({ type: "listItem", content: [paragraph(text)] });

function editorWith(...content: JSONContent[]): Editor {
  return new Editor({
    element: null,
    extensions: createFolioExtensions(),
    content: { type: "doc", content },
  });
}

function imagePosition(editor: Editor): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "studyImage") found = pos;
  });
  return found;
}

function move(editor: Editor, direction: -1 | 1): boolean {
  const from = imagePosition(editor);
  const target = getAdjacentMoveTarget(editor.state.doc, from, direction);
  const tr = target === null ? null : moveBlock(editor.state, from, target);
  if (!tr) return false;
  editor.view.dispatch(tr);
  editor.state.doc.check();
  return true;
}

/** Reading order, with the image shown as [image]. */
function outline(editor: Editor): string {
  const parts: string[] = [];
  editor.state.doc.descendants((node) => {
    if (node.isText) parts.push(node.text ?? "");
    if (node.type.name === "studyImage") parts.push("[image]");
  });
  return parts.join(" ");
}

describe("Images in notes", () => {
  it("moves up and down between paragraphs and stops at the ends", () => {
    const editor = editorWith(paragraph("one"), paragraph("two"), image);
    expect(move(editor, 1)).toBe(false);
    expect(move(editor, -1)).toBe(true);
    expect(outline(editor)).toBe("one [image] two");
    expect(move(editor, -1)).toBe(true);
    expect(outline(editor)).toBe("[image] one two");
    expect(move(editor, -1)).toBe(false);
    expect(move(editor, 1)).toBe(true);
    expect(outline(editor)).toBe("one [image] two");
  });

  it("stays selected and keeps its caption after a move", () => {
    const editor = editorWith(image, paragraph("one"));
    move(editor, 1);
    const { selection } = editor.state;
    expect(selection).toBeInstanceOf(NodeSelection);
    expect((selection as NodeSelection).node.attrs.caption).toBe("Heart");
  });

  it("can go between the items of a list, and is kept when saved", () => {
    const editor = editorWith(
      { type: "bulletList", content: [item("a"), item("b"), item("c")] },
      image
    );
    expect(move(editor, -1)).toBe(true);
    expect(outline(editor)).toBe("a b [image] c");
    const saved = sanitizeRichTextDoc(editor.getJSON());
    expect(JSON.stringify(saved)).toContain(IMAGE_ID);
    expect(saved?.content).toHaveLength(1);
  });

  it("leaves a valid callout behind when its only content moves out", () => {
    const editor = editorWith(paragraph("one"), { type: "callout", content: [image] });
    expect(move(editor, -1)).toBe(true);
    expect(outline(editor)).toContain("[image]");
    expect(editor.getJSON().content?.at(-1)?.type).toBe("callout");
  });

  it("is never replaced by typing or by another image", () => {
    const editor = editorWith(image);
    editor.commands.setNodeSelection(0);
    editor.view.dispatch(typeBelowSelectedImage(editor.state, "Hi")!);
    expect(outline(editor)).toBe("[image] Hi");

    editor.commands.setNodeSelection(0);
    editor.commands.insertStudyImage({ imageId: IMAGE_ID });
    expect(outline(editor)).toBe("[image] [image] Hi");
  });

  it("sizes the frame to the image, without empty bars beside tall ones", () => {
    expect(imageFrameWidth(50, { width: 1600, height: 900 })).toBe("min(50%, 960px)");
    expect(imageFrameWidth(100, { width: 500, height: 1000 })).toBe("min(100%, 270px)");
    expect(imageFrameWidth(5)).toBe("20%");
    expect(snapImageWidth(51.6)).toBe(50);
    expect(snapImageWidth(61.6)).toBe(62);
  });

  it("includes the gutter in wrapped widths so adjacent half-width images fit", () => {
    expect(imageFrameWidth(50, null, true)).toBe("calc(50% - var(--note-image-gap, 0.5rem))");
    expect(imageFrameWidth(100, null, true)).toBe("calc(65% - var(--note-image-gap, 0.5rem))");
    expect(imageFrameWidth(50, { width: 500, height: 1000 }, true)).toBe(
      "min(calc(50% - var(--note-image-gap, 0.5rem)), 270px)"
    );
    // Switching wrapping off restores the saved size, without the gutter.
    expect(imageFrameWidth(50, null, false)).toBe("50%");
  });

  it("keeps a new image row when saved and loaded", () => {
    const editor = editorWith({ ...image, attrs: { ...image.attrs, align: "left", wrap: true, breakBefore: true, widthPercent: 25 } }, paragraph("Text beside the images"));
    const saved = sanitizeRichTextDoc(editor.getJSON());
    expect(saved?.content[0]?.attrs).toMatchObject({ align: "left", wrap: true, breakBefore: true });
    const loaded = editorWith(...saved!.content);
    expect(loaded.state.doc.firstChild?.attrs.breakBefore).toBe(true);
    loaded.commands.setNodeSelection(0);
    loaded.commands.updateStudyImage({ wrap: false });
    expect(sanitizeRichTextDoc(loaded.getJSON())?.content[0]?.attrs).not.toHaveProperty("breakBefore");
    loaded.destroy();
    editor.destroy();
  });

  it("calculates a resized preview without changing the image aspect ratio", () => {
    expect(imagePixelWidth({ align: "left", wrap: true, widthPercent: 50 }, 600, { width: 400, height: 300 })).toBe(292);
    expect(imagePixelWidth({ align: "center", wrap: false, widthPercent: 100 }, 600, { width: 500, height: 1000 })).toBe(270);
  });

  it("goes beside the text when dragged to a side, and back in the middle", () => {
    const full = { align: "center", wrap: false, widthPercent: 100 } as const;
    expect(placementFromDrag(full, 0.5, 5)).toEqual(full);
    const right = placementFromDrag(full, 0.8, 100);
    expect(right).toEqual({ align: "right", wrap: true, widthPercent: 50 });
    expect(placementFromDrag(right, 0.2, -100).align).toBe("left");
    expect(placementFromDrag(right, 0.5, -60)).toEqual({
      align: "center",
      wrap: false,
      widthPercent: 50,
    });
    // Moving straight up or down keeps the side it was on.
    expect(placementFromDrag(right, 0.5, 10)).toEqual(right);
  });

  it("saves the side it is on, but leaves other images unchanged", () => {
    const editor = editorWith(paragraph("one"), image);
    const tr = moveBlock(editor.state, imagePosition(editor), 0, { align: "right", wrap: true });
    editor.view.dispatch(tr!);
    expect(sanitizeRichTextDoc(editor.getJSON())?.content[0]?.attrs).toMatchObject({
      align: "right",
      wrap: true,
    });
    const plain = sanitizeRichTextDoc(editorWith(image).getJSON());
    expect(plain?.content[0]?.attrs).not.toHaveProperty("wrap");
  });

  it("changes only the side when dropped where it already is", () => {
    const editor = editorWith(image, paragraph("one"));
    expect(moveBlock(editor.state, 0, 0)).toBeNull();
    const tr = moveBlock(editor.state, 0, 0, { align: "left", wrap: true });
    expect(tr?.doc.firstChild?.attrs).toMatchObject({ align: "left", wrap: true });
  });

  it("takes its own line inside a list, where there is no room beside it", () => {
    const editor = editorWith(
      { type: "bulletList", content: [item("a"), item("b")] },
      { type: "studyImage", attrs: { imageId: IMAGE_ID, align: "left", wrap: true } }
    );
    move(editor, -1);
    expect(outline(editor)).toBe("a [image] b");
    expect((editor.state.selection as NodeSelection).node.attrs.wrap).toBe(false);
  });
});
