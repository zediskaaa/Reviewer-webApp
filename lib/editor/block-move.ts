import {
  NodeSelection,
  TextSelection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";

const LIST_TYPES = new Set(["bulletList", "orderedList", "taskList"]);
const CONTAINER_TYPES = new Set(["callout", "blockquote"]);

/**
 * Every position where a whole block can go, in reading order: between
 * blocks, inside callouts and quotes, and after each item of a list.
 */
export function getBlockDropPositions(doc: ProseMirrorNode): number[] {
  const positions: number[] = [];

  const visit = (parent: ProseMirrorNode, start: number) => {
    parent.forEach((child, offset) => {
      const pos = start + offset;
      positions.push(pos);
      if (LIST_TYPES.has(child.type.name)) {
        child.forEach((item, itemOffset, itemIndex) => {
          // After the last item is the same place as after the list.
          if (itemIndex < child.childCount - 1) {
            positions.push(pos + 1 + itemOffset + item.nodeSize - 1);
          }
        });
      } else if (CONTAINER_TYPES.has(child.type.name)) {
        visit(child, pos + 1);
      }
    });
    positions.push(start + parent.content.size);
  };

  visit(doc, 0);
  return positions;
}

/** Positions the block at `from` can move to, leaving out where it already is. */
function getMoveTargets(doc: ProseMirrorNode, from: number): number[] {
  const node = doc.nodeAt(from);
  if (!node) return [];
  return getBlockDropPositions(doc).filter((pos) => {
    if (pos >= from && pos <= from + node.nodeSize) return false;
    const $pos = doc.resolve(pos);
    return $pos.parent.canReplaceWith($pos.index(), $pos.index(), node.type);
  });
}

/** The next place up (-1) or down (1), or null at the start or end. */
export function getAdjacentMoveTarget(
  doc: ProseMirrorNode,
  from: number,
  direction: -1 | 1
): number | null {
  const targets = getMoveTargets(doc, from);
  const next =
    direction === -1
      ? targets.filter((pos) => pos < from).at(-1)
      : targets.find((pos) => pos > from);
  return next ?? null;
}

/** Text can flow around an image here. List items are too narrow for it. */
export function canWrapAt(doc: ProseMirrorNode, pos: number): boolean {
  const { name } = doc.resolve(pos).parent.type;
  return name === "doc" || CONTAINER_TYPES.has(name);
}

/**
 * Moves the block at `from` to `to`, optionally with changed attributes, and
 * selects it. Null when it cannot, or when nothing would change.
 */
export function moveBlock(
  state: EditorState,
  from: number,
  to: number,
  attrs?: Record<string, unknown>
): Transaction | null {
  const node = state.doc.nodeAt(from);
  if (!node) return null;
  const end = from + node.nodeSize;
  const staysHere = to >= from && to <= end;
  if (!staysHere && !getMoveTargets(state.doc, from).includes(to)) return null;

  const nextAttrs = { ...node.attrs, ...attrs };
  if (nextAttrs.wrap && !canWrapAt(state.doc, to)) nextAttrs.wrap = false;
  const moved = node.type.create(nextAttrs, node.content, node.marks);
  if (staysHere && moved.eq(node)) return null;

  const tr = state.tr;
  if (staysHere) {
    tr.replaceWith(from, end, moved);
    return tr.setSelection(NodeSelection.create(tr.doc, from));
  }
  if (state.doc.resolve(from).parent.childCount === 1) {
    // A callout, quote or table cell may not be left empty.
    tr.replaceWith(from, end, state.schema.nodes.paragraph!.create());
  } else {
    tr.delete(from, end);
  }
  const target = tr.mapping.map(to);
  tr.insert(target, moved);
  return tr.setSelection(NodeSelection.create(tr.doc, target));
}

/** Typing while an image is selected continues below it instead of replacing it. */
export function typeBelowSelectedImage(
  state: EditorState,
  text: string
): Transaction | null {
  const { selection, schema } = state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== "studyImage") {
    return null;
  }
  const at = selection.to;
  const tr = state.tr.insert(at, schema.nodes.paragraph!.create(null, schema.text(text)));
  return tr.setSelection(TextSelection.create(tr.doc, at + 1 + text.length)).scrollIntoView();
}

function visibleRect(view: EditorView, pos: number): DOMRect | null {
  const dom = view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const rect = dom.getBoundingClientRect();
  if (rect.height > 0) return rect;
  // An image beside text floats, so its own block has no height.
  const image = dom.querySelector("[data-image-box]")?.getBoundingClientRect();
  return image && image.height > 0 ? image : null;
}

export interface BlockDropPosition {
  pos: number;
  /** Edges relative to the editor, so scrolling needs no new block measurements. */
  top: number;
  middle: number;
  breakBefore?: boolean;
  side?: "left" | "right";
}

/** Measure once per drag; moving the picture with a transform keeps these valid. */
export function measureBlockDropPositions(view: EditorView, from: number): BlockDropPosition[] {
  const { doc } = view.state;
  const node = doc.nodeAt(from);
  if (!node) return [];
  const origin = view.dom.getBoundingClientRect().top;
  const rects = new Map<number, DOMRect | null>();
  const read = (pos: number) => {
    if (!rects.has(pos)) rects.set(pos, visibleRect(view, pos));
    return rects.get(pos) ?? null;
  };
  const targets: BlockDropPosition[] = [];
  const own = read(from);
  if (own) targets.push({ pos: from, top: own.top - origin, middle: (own.top + own.bottom) / 2 - origin });
  for (const pos of getMoveTargets(doc, from)) {
    const { nodeBefore, nodeAfter } = doc.resolve(pos);
    const below = nodeAfter ? read(pos) : null;
    const above = nodeBefore ? read(pos - nodeBefore.nodeSize) : null;
    if (!below && !above) continue;
    targets.push({
      pos,
      top: (below?.top ?? above!.bottom) - origin,
      middle: (below && above ? (above.bottom + below.top) / 2 : below?.top ?? above!.bottom) - origin,
    });
    if (nodeBefore?.type.name === "studyImage" && nodeBefore.attrs.wrap && above &&
      (nodeBefore.attrs.align === "left" || nodeBefore.attrs.align === "right")) {
      targets.push({ pos, top: above.bottom - origin, middle: above.bottom - origin,
        breakBefore: true, side: nodeBefore.attrs.align });
    }
  }
  return targets;
}

export function nearestBlockDropPosition(
  targets: readonly BlockDropPosition[],
  y: number,
  byTopEdge: boolean,
  side?: "left" | "center" | "right"
): BlockDropPosition | null {
  let nearest: BlockDropPosition | null = null;
  let shortest = Infinity;
  for (const target of targets) {
    if (target.breakBefore && (!byTopEdge || (side && target.side !== side))) continue;
    const rawDistance = Math.abs((byTopEdge ? target.top : target.middle) - y);
    // A little magnetism makes the space directly below an image easy to hit,
    // even when its document boundary shares a row with flowing text.
    const distance = target.breakBefore ? Math.max(0, rawDistance - 12) : rawDistance;
    if (distance < shortest || (distance === shortest && target.breakBefore)) {
      shortest = distance;
      nearest = target;
    }
  }
  return nearest;
}
