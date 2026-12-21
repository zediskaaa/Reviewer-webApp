import * as React from "react";
import { useImageExtent } from "@/hooks/use-image-extent";
import { createRoot } from "react-dom/client";
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type NodeViewProps } from "@tiptap/react";
import { createFolioExtensions } from "@/lib/editor/extensions";
import { imageFrameWidth, type ImagePlacement } from "@/lib/images/layout";
import { useImageDrag } from "@/hooks/use-image-drag";
import { useImageResize } from "@/hooks/use-image-resize";
import { StudyImageWidthControl } from "@/components/editor/study-image-width-control";
import { StudyImageToolbar } from "@/components/editor/study-image-toolbar";

const PopoverMode = React.createContext(false);

const size = { width: 400, height: 300 };
const metrics = { transactions: 0, saves: 0, blockReads: 0 };
const browserWindow = window as typeof window & { imageHarness: unknown };
function TestImage({ editor, getPos, node, updateAttributes }: NodeViewProps) {
  const popoverMode = React.useContext(PopoverMode);
  const layerId = React.useId();
  const figureRef = React.useRef<HTMLElement | null>(null);
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const indicatorRef = React.useRef<HTMLSpanElement | null>(null);
  const placement = node.attrs as ImagePlacement;
  useImageExtent(figureRef, `${placement.offsetX}/${placement.offsetY}/${placement.widthPercent}`);
  const { dragging, setSurface, onPointerDown, consumeDragClick } = useImageDrag({ editor, getPos, placement, size });
  const resize = useImageResize({
    width: placement.widthPercent, wrap: placement.wrap, align: placement.align, size,
    figureRef, frameRef, indicatorRef,
    commit: (widthPercent) => updateAttributes({ widthPercent, breakBefore: false }),
  });
  return (
    <NodeViewWrapper
      ref={figureRef} as="figure" contentEditable={false}
      data-image-wrap={placement.wrap ? "" : undefined}
      data-image-align={placement.align} data-image-dragging={dragging ? "" : undefined}
      data-image-break={placement.wrap && placement.breakBefore ? "" : undefined}
      className={placement.wrap ? "my-0" : "my-4 clear-both"}
      style={{ position: "relative", left: `${(placement.offsetX ?? 0) * 100}%`, top: placement.offsetY ?? 0, width: placement.wrap ? imageFrameWidth(placement.widthPercent, size, true) : "100%", clear: placement.wrap ? undefined : "both", marginBlock: placement.wrap ? undefined : "8px" }}
    >
      <div data-image-box="" style={{ position: "relative" }}>
        <div ref={frameRef} data-image-frame="" style={{ position: "relative", width: placement.wrap ? undefined : imageFrameWidth(placement.widthPercent, size), marginLeft: !placement.wrap && placement.align !== "left" ? "auto" : 0, marginRight: !placement.wrap && placement.align !== "right" ? "auto" : 0 }}>
          <button data-photo={String(node.attrs.imageId)} ref={setSurface} onPointerDown={onPointerDown} onMouseDown={(event) => event.preventDefault()} onClick={() => {
            const pos = getPos();
            if (!consumeDragClick() && pos !== undefined) editor.commands.setNodeSelection(pos);
          }} style={{ padding: 0, border: 0, display: "block", width: "100%" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img draggable={false} alt="Test image" width={400} height={300} style={{ display: "block", width: "100%", height: "auto", pointerEvents: "none" }} src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect width='400' height='300' fill='steelblue'/%3E%3C/svg%3E" />
          </button>
          <span ref={indicatorRef} hidden data-size-indicator="" style={{ position: "absolute", bottom: 8, left: 8, background: "white", color: "black" }} />
          <button type="button" aria-label="Resize image" data-editor-chrome="true" data-corner={placement.align === "right" ? "left" : "right"} onPointerDown={resize.onCornerPointerDown} onKeyDown={resize.onCornerKeyDown} className="folio-image-resize-handle" />
          {popoverMode ? (
            <StudyImageToolbar parentLayerId={layerId}>
              <StudyImageWidthControl width={placement.widthPercent} max={placement.wrap ? 65 : 100} onPreview={resize.preview} onCommit={resize.commit} onCancel={resize.cancel} />
            </StudyImageToolbar>
          ) : null}
        </div>
      </div>
      {!popoverMode ? <div data-editor-chrome="true" style={{ position: "fixed", left: 680, top: 40, width: 100 }}>
        <StudyImageWidthControl width={placement.widthPercent} max={placement.wrap ? 65 : 100} onPreview={resize.preview} onCommit={resize.commit} onCancel={resize.cancel} />
      </div> : null}
    </NodeViewWrapper>
  );
}

function Harness() {
  const [popoverMode, setPopoverMode] = React.useState(false);
  const editor = useEditor({
    extensions: createFolioExtensions({ imageNodeView: ReactNodeViewRenderer(TestImage) }),
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: "reviewer-prose" } },
    content: { type: "doc", content: [
      { type: "studyImage", attrs: { imageId: "11111111-2222-4333-8444-555555555555", widthPercent: 50, align: "left", wrap: true } },
      ...Array.from({ length: 120 }, (_, i) => ({ type: "paragraph", content: [{ type: "text", text: `Paragraph ${i}: Text stays in its original place during a drag.` }] })),
    ] },
    onTransaction: () => { metrics.transactions++; },
    onUpdate: ({ editor: current }) => { metrics.saves++; JSON.stringify(current.getJSON()); },
  });
  /* eslint-disable react-hooks/immutability -- Test instrumentation counts calls to the editor's block measurement method. */
  React.useEffect(() => {
    if (!editor) return;
    const original = editor.view.nodeDOM.bind(editor.view);
    editor.view.nodeDOM = (pos) => { metrics.blockReads++; return original(pos); };
    browserWindow.imageHarness = {
      loadOwnLinePair: () => {
        setPopoverMode(false);
        editor.commands.setContent({ type: "doc", content: [
          { type: "studyImage", attrs: { imageId: "11111111-2222-4333-8444-555555555555", widthPercent: 35, align: "left" } },
          { type: "studyImage", attrs: { imageId: "22222222-2222-4333-8444-555555555555", widthPercent: 25, align: "right" } },
          { type: "paragraph", content: [{ type: "text", text: "Text beneath the pictures remains selectable." }] },
        ] }, { emitUpdate: false });
      },
      selectedImage: () => editor.state.doc.nodeAt(editor.state.selection.from)?.attrs.imageId,
      loadPopoverPair: () => {
        setPopoverMode(true);
        editor.commands.setContent({ type: "doc", content: [
          { type: "studyImage", attrs: { imageId: "11111111-2222-4333-8444-555555555555", widthPercent: 50, align: "right", wrap: true } },
          { type: "studyImage", attrs: { imageId: "22222222-2222-4333-8444-555555555555", widthPercent: 20, align: "left", wrap: true } },
          { type: "paragraph", content: [{ type: "text", text: "The resize menu must stay under the pointer when an image grows beyond the remaining row space." }] },
        ] }, { emitUpdate: false });
      },
      loadForcedRowPair: () => {
        setPopoverMode(true);
        editor.commands.setContent({ type: "doc", content: [
          { type: "studyImage", attrs: { imageId: "11111111-2222-4333-8444-555555555555", widthPercent: 65, align: "left", wrap: true } },
          { type: "studyImage", attrs: { imageId: "22222222-2222-4333-8444-555555555555", widthPercent: 35, align: "left", wrap: true, breakBefore: true } },
          { type: "paragraph", content: [{ type: "text", text: "Sizing should show immediately whether the images fit beside one another." }] },
        ] }, { emitUpdate: false });
      },
      loadPair: () => editor.commands.setContent({ type: "doc", content: [
        { type: "studyImage", attrs: { imageId: "11111111-2222-4333-8444-555555555555", widthPercent: 50, align: "left", wrap: true } },
        { type: "paragraph", content: [{ type: "text", text: "Text must stay beside the large image after a cancelled or unchanged drag." }] },
        { type: "studyImage", attrs: { imageId: "22222222-2222-4333-8444-555555555555", widthPercent: 25, align: "center", wrap: false } },
      ] }, { emitUpdate: false }),
      loadRightPair: () => editor.commands.setContent({ type: "doc", content: [
        { type: "studyImage", attrs: { imageId: "11111111-2222-4333-8444-555555555555", widthPercent: 50, align: "left", wrap: true } },
        { type: "studyImage", attrs: { imageId: "22222222-2222-4333-8444-555555555555", widthPercent: 25, align: "right", wrap: true } },
        { type: "paragraph", content: [{ type: "text", text: "Text flows beside two images." }] },
      ] }, { emitUpdate: false }),
      closeTools: () => setPopoverMode(false),
      reload: () => editor.commands.setContent(editor.getJSON(), { emitUpdate: false }),
      reset: () => { metrics.transactions = 0; metrics.saves = 0; metrics.blockReads = 0; },
      state: () => {
        let attrs;
        editor.state.doc.descendants((node) => { if (node.type.name === "studyImage") attrs = node.attrs; });
        const indicators = Array.from(editor.view.dom.querySelectorAll<HTMLElement>("[data-size-indicator]"));
        const indicator = indicators.find((el) => !el.hidden) ?? indicators.at(-1);
        return { ...metrics, attrs, doc: editor.getJSON(), paragraphs: Array.from(editor.view.dom.querySelectorAll('p')).filter((p) => p.textContent?.trim()).map((p) => ({ top: p.getBoundingClientRect().top, left: p.getBoundingClientRect().left, width: p.getBoundingClientRect().width })), indicator: indicator?.textContent,
          indicatorHidden: indicator?.hidden,
          transform: document.querySelector<HTMLElement>("[data-image-box]")?.style.transform,
          imageCount: document.querySelectorAll("[data-photo] img").length };
      },
    };
  }, [editor]);
  /* eslint-enable react-hooks/immutability */
  return <PopoverMode.Provider value={popoverMode}><div style={{ position: "relative", width: 640, height: 480, overflow: "auto", border: "1px solid gray" }}><EditorContent editor={editor} /></div></PopoverMode.Provider>;
}
createRoot(document.getElementById("root")!).render(<Harness />);
