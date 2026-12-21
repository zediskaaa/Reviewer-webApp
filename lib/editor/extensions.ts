import {
  Extension,
  Mark,
  Node,
  mergeAttributes,
  type Extensions,
  type NodeViewRenderer,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TextStyle, Color, FontSize } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import {
  Table,
  TableRow,
  TableHeader,
  TableCell,
} from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { NodeSelection, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  extractClozeGroupsFromDoc,
  isSafeUrl,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import { isStudyMetaParagraph } from "@/lib/reviewers/study-meta";
import type {
  CalloutTone,
  ImageAlignment,
  RichTextNode,
} from "@/types/database";

// ============================================================================
// TYPE AUGMENTATIONS FOR CUSTOM COMMANDS & STORAGE
// ============================================================================

export interface StudyImageAttrs {
  imageId: string;
  widthPercent: number;
  align: ImageAlignment;
  caption: string;
  alt: string;
  wrap?: boolean;
  breakBefore?: boolean;
}

export interface SearchMatchRange {
  from: number;
  to: number;
}

export interface FindReplaceStorage {
  searchTerm: string;
  replaceTerm: string;
  caseSensitive: boolean;
  results: SearchMatchRange[];
  currentIndex: number;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    indent: {
      indent: () => ReturnType;
      outdent: () => ReturnType;
    };
    callout: {
      setCallout: (attrs?: { tone?: CalloutTone }) => ReturnType;
      toggleCallout: (attrs?: { tone?: CalloutTone }) => ReturnType;
      setCalloutTone: (tone: CalloutTone) => ReturnType;
    };
    cloze: {
      setCloze: (attrs: { group: number; hint?: string | null }) => ReturnType;
      unsetCloze: () => ReturnType;
    };
    studyImage: {
      insertStudyImage: (attrs: Partial<StudyImageAttrs> & { imageId: string }) => ReturnType;
      updateStudyImage: (attrs: Partial<StudyImageAttrs>) => ReturnType;
    };
    findReplace: {
      setSearchTerm: (searchTerm: string) => ReturnType;
      setReplaceTerm: (replaceTerm: string) => ReturnType;
      setSearchCaseSensitive: (caseSensitive: boolean) => ReturnType;
      nextSearchMatch: () => ReturnType;
      prevSearchMatch: () => ReturnType;
      replaceCurrentMatch: () => ReturnType;
      replaceAllMatches: () => ReturnType;
      clearSearch: () => ReturnType;
    };
  }
}

// ============================================================================
// 1. INDENTATION EXTENSION (PARAGRAPHS & HEADINGS, LEVELS 0..4)
// ============================================================================

const MAX_INDENT = 4;

export const IndentExtension = Extension.create({
  name: "indent",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => {
              const raw = Number(element.getAttribute("data-indent") ?? 0);
              return Number.isInteger(raw)
                ? Math.min(MAX_INDENT, Math.max(0, raw))
                : 0;
            },
            renderHTML: (attributes) => {
              const level = Number(attributes.indent ?? 0);
              if (!level || level <= 0) return {};
              return {
                "data-indent": String(level),
                style: `margin-left: ${level * 1.75}rem;`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const adjustIndent =
      (delta: 1 | -1) =>
      ({
        tr,
        state,
        dispatch,
      }: {
        tr: import("@tiptap/pm/state").Transaction;
        state: import("@tiptap/pm/state").EditorState;
        dispatch?: (tr: import("@tiptap/pm/state").Transaction) => void;
      }) => {
        const { from, to } = state.selection;
        let changed = false;

        state.doc.nodesBetween(from, to, (node, pos) => {
          if (node.type.name === "paragraph" || node.type.name === "heading") {
            const current = Number(node.attrs.indent ?? 0);
            const next = Math.min(MAX_INDENT, Math.max(0, current + delta));
            if (next !== current) {
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                indent: next,
              });
              changed = true;
            }
          }
        });

        if (changed && dispatch) {
          dispatch(tr);
        }
        return changed;
      };

    return {
      indent: () => (props) => {
        if (props.editor.isActive("listItem")) {
          return props.editor.commands.sinkListItem("listItem");
        }
        if (props.editor.isActive("taskItem")) {
          return props.editor.commands.sinkListItem("taskItem");
        }
        return adjustIndent(1)(props);
      },
      outdent: () => (props) => {
        if (props.editor.isActive("listItem")) {
          return props.editor.commands.liftListItem("listItem");
        }
        if (props.editor.isActive("taskItem")) {
          return props.editor.commands.liftListItem("taskItem");
        }
        return adjustIndent(-1)(props);
      },
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-]": () => this.editor.commands.indent(),
      "Mod-[": () => this.editor.commands.outdent(),
      Tab: () => {
        if (
          this.editor.isActive("listItem") ||
          this.editor.isActive("taskItem")
        ) {
          return this.editor.commands.indent();
        }
        return false;
      },
      "Shift-Tab": () => {
        if (
          this.editor.isActive("listItem") ||
          this.editor.isActive("taskItem")
        ) {
          return this.editor.commands.outdent();
        }
        return false;
      },
    };
  },
});

// ============================================================================
// 2. CALLOUT BLOCK NODE (INFO / TIP / WARNING / NOTE)
// ============================================================================

export const CalloutExtension = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      tone: {
        default: "info" as CalloutTone,
        parseHTML: (element) =>
          (element.getAttribute("data-callout-tone") as CalloutTone) || "info",
        renderHTML: (attributes) => ({
          "data-callout-tone": attributes.tone || "info",
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-callout]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-callout": "",
        class: "folio-callout",
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setCallout:
        (attrs) =>
        ({ commands }) =>
          commands.wrapIn(this.name, { tone: attrs?.tone ?? "info" }),
      toggleCallout:
        (attrs) =>
        ({ commands }) =>
          commands.toggleWrap(this.name, { tone: attrs?.tone ?? "info" }),
      setCalloutTone:
        (tone) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, { tone }),
    };
  },
});

// ============================================================================
// 3. CLOZE DELETION MARK (c1, c2, ... + OPTIONAL HINT)
// ============================================================================

export const ClozeExtension = Mark.create<{ enabled: boolean }>({
  name: "cloze",
  inclusive: false,

  addOptions() {
    return {
      enabled: false,
    };
  },

  addAttributes() {
    return {
      group: {
        default: 1,
        parseHTML: (element) => Number(element.getAttribute("data-cloze-group") ?? 1),
        renderHTML: (attributes) => ({
          "data-cloze-group": String(attributes.group ?? 1),
        }),
      },
      hint: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-cloze-hint") || null,
        renderHTML: (attributes) =>
          attributes.hint ? { "data-cloze-hint": String(attributes.hint) } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-cloze-group]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        class: "folio-cloze-mark",
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setCloze:
        (attrs) =>
        ({ commands }) =>
          commands.setMark(this.name, {
            group: Math.min(20, Math.max(1, Math.round(attrs.group || 1))),
            hint: attrs.hint?.trim() || null,
          }),
      unsetCloze:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Shift-c": () => {
        if (!this.options.enabled) return false;
        if (this.editor.isActive("cloze")) {
          return this.editor.commands.unsetCloze();
        }
        const existing = extractClozeGroupsFromDoc(
          sanitizeRichTextDoc(this.editor.getJSON())
        );
        const used = new Set(existing.map((g) => g.group));
        let nextGroup = 1;
        while (used.has(nextGroup) && nextGroup < 20) {
          nextGroup += 1;
        }
        return this.editor.commands.setCloze({ group: nextGroup, hint: null });
      },
    };
  },
});

// ============================================================================
// 4. STUDY IMAGE ATOM NODE (UUID REFERENCE ONLY — NEVER PERSISTS SIGNED URLS)
// ============================================================================

export const StudyImageExtension = Node.create<{
  nodeView?: NodeViewRenderer;
}>({
  name: "studyImage",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return {
      nodeView: undefined,
    };
  },

  addAttributes() {
    return {
      imageId: {
        default: "",
      },
      widthPercent: {
        default: 100,
      },
      align: {
        default: "center" as ImageAlignment,
      },
      caption: {
        default: "",
      },
      alt: {
        default: "",
      },
      wrap: {
        default: false,
      },
      breakBefore: {
        default: false,
      },
      offsetX: { default: 0 },
      offsetY: { default: 0 },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure[data-study-image-id]",
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          const imageId = el.getAttribute("data-study-image-id") ?? "";
          if (!imageId) return false;
          return {
            imageId,
            widthPercent: Number(el.getAttribute("data-width-percent") ?? 100),
            align: (el.getAttribute("data-align") as ImageAlignment) || "center",
            caption: el.getAttribute("data-caption") ?? "",
            alt: el.getAttribute("data-alt") ?? "",
            wrap: el.getAttribute("data-wrap") === "true",
            breakBefore: el.getAttribute("data-break-before") === "true",
            offsetX: Number(el.getAttribute("data-offset-x") ?? 0),
            offsetY: Number(el.getAttribute("data-offset-y") ?? 0),
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "figure",
      {
        "data-study-image-id": String(HTMLAttributes.imageId ?? ""),
        "data-width-percent": String(HTMLAttributes.widthPercent ?? 100),
        "data-align": String(HTMLAttributes.align ?? "center"),
        "data-caption": String(HTMLAttributes.caption ?? ""),
        "data-alt": String(HTMLAttributes.alt ?? ""),
        "data-wrap": String(Boolean(HTMLAttributes.wrap)),
        "data-break-before": String(Boolean(HTMLAttributes.breakBefore)),
        "data-offset-x": String(HTMLAttributes.offsetX ?? 0),
        "data-offset-y": String(HTMLAttributes.offsetY ?? 0),
        class: "folio-study-image-node",
      },
    ];
  },

  addNodeView() {
    if (this.options.nodeView) {
      return this.options.nodeView;
    }
    return null as unknown as NodeViewRenderer;
  },

  addCommands() {
    return {
      insertStudyImage:
        (attrs) =>
        ({ commands, state }) => {
          const image = {
            type: this.name,
            attrs: {
              imageId: attrs.imageId,
              widthPercent: attrs.widthPercent ?? 100,
              align: attrs.align ?? "center",
              wrap: attrs.wrap ?? false,
              breakBefore: attrs.breakBefore ?? false,
              caption: attrs.caption ?? "",
              alt: attrs.alt ?? "",
            },
          };
          // With an image selected, the new one goes below instead of replacing it.
          return state.selection instanceof NodeSelection
            ? commands.insertContentAt(state.selection.to, image)
            : commands.insertContent(image);
        },
      updateStudyImage:
        (attrs) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, attrs),
    };
  },
});

// ============================================================================
// 5. FIND & REPLACE EXTENSION (PROSEMIRROR DECORATION PLUGIN)
// ============================================================================

const findReplacePluginKey = new PluginKey("folioFindReplace");

function computeSearchMatches(
  doc: ProseMirrorNode,
  searchTerm: string,
  caseSensitive: boolean
): SearchMatchRange[] {
  if (!searchTerm) return [];
  const matches: SearchMatchRange[] = [];
  const needle = caseSensitive ? searchTerm : searchTerm.toLowerCase();

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const haystack = caseSensitive ? node.text : node.text.toLowerCase();
    let idx = haystack.indexOf(needle);
    while (idx !== -1) {
      matches.push({
        from: pos + idx,
        to: pos + idx + searchTerm.length,
      });
      idx = haystack.indexOf(needle, idx + Math.max(1, searchTerm.length));
    }
  });

  return matches;
}

export const FindReplaceExtension = Extension.create<
  Record<string, never>,
  FindReplaceStorage
>({
  name: "findReplace",

  addStorage() {
    return {
      searchTerm: "",
      replaceTerm: "",
      caseSensitive: false,
      results: [],
      currentIndex: 0,
    };
  },

  addCommands() {
    const refreshPlugin = (editor: import("@tiptap/core").Editor) => {
      editor.view.dispatch(
        editor.state.tr.setMeta(findReplacePluginKey, { updated: true })
      );
    };

    const focusMatch = (
      editor: import("@tiptap/core").Editor,
      match: SearchMatchRange | undefined
    ) => {
      if (!match) return;
      editor
        .chain()
        .setTextSelection({ from: match.from, to: match.to })
        .scrollIntoView()
        .run();
    };

    return {
      setSearchTerm:
        (searchTerm) =>
        ({ editor }) => {
          this.storage.searchTerm = searchTerm;
          this.storage.results = computeSearchMatches(
            editor.state.doc,
            searchTerm,
            this.storage.caseSensitive
          );
          this.storage.currentIndex = 0;
          refreshPlugin(editor);
          return true;
        },
      setReplaceTerm:
        (replaceTerm) =>
        () => {
          this.storage.replaceTerm = replaceTerm;
          return true;
        },
      setSearchCaseSensitive:
        (caseSensitive) =>
        ({ editor }) => {
          this.storage.caseSensitive = caseSensitive;
          this.storage.results = computeSearchMatches(
            editor.state.doc,
            this.storage.searchTerm,
            caseSensitive
          );
          this.storage.currentIndex = 0;
          refreshPlugin(editor);
          return true;
        },
      nextSearchMatch:
        () =>
        ({ editor }) => {
          const total = this.storage.results.length;
          if (total === 0) return false;
          this.storage.currentIndex = (this.storage.currentIndex + 1) % total;
          focusMatch(editor, this.storage.results[this.storage.currentIndex]);
          refreshPlugin(editor);
          return true;
        },
      prevSearchMatch:
        () =>
        ({ editor }) => {
          const total = this.storage.results.length;
          if (total === 0) return false;
          this.storage.currentIndex =
            (this.storage.currentIndex - 1 + total) % total;
          focusMatch(editor, this.storage.results[this.storage.currentIndex]);
          refreshPlugin(editor);
          return true;
        },
      // Both replace commands edit the shared `tr`; the plugin below then
      // recomputes the matches for the changed document.
      replaceCurrentMatch:
        () =>
        ({ tr, dispatch }) => {
          const match = this.storage.results[this.storage.currentIndex];
          if (!match) return false;
          if (dispatch) {
            tr.insertText(this.storage.replaceTerm, match.from, match.to);
          }
          return true;
        },
      replaceAllMatches:
        () =>
        ({ tr, dispatch }) => {
          const matches = this.storage.results;
          if (matches.length === 0) return false;
          if (dispatch) {
            // Last to first, so earlier positions stay intact
            for (const match of [...matches].reverse()) {
              tr.insertText(this.storage.replaceTerm, match.from, match.to);
            }
          }
          return true;
        },
      clearSearch:
        () =>
        ({ editor }) => {
          this.storage.searchTerm = "";
          this.storage.replaceTerm = "";
          this.storage.results = [];
          this.storage.currentIndex = 0;
          refreshPlugin(editor);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const storage = this.storage;

    return [
      new Plugin({
        key: findReplacePluginKey,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, _old, _oldState, newState) => {
            if (!storage.searchTerm) {
              storage.results = [];
              storage.currentIndex = 0;
              return DecorationSet.empty;
            }
            if (tr.docChanged || tr.getMeta(findReplacePluginKey)) {
              const matches = computeSearchMatches(
                newState.doc,
                storage.searchTerm,
                storage.caseSensitive
              );
              storage.results = matches;
              if (storage.currentIndex >= matches.length) {
                storage.currentIndex = 0;
              }
              const decorations = matches.map((m, idx) =>
                Decoration.inline(m.from, m.to, {
                  class:
                    idx === storage.currentIndex
                      ? "folio-search-match folio-search-match-active"
                      : "folio-search-match",
                })
              );
              return DecorationSet.create(newState.doc, decorations);
            }
            return _old.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations(state) {
            return findReplacePluginKey.getState(state) as DecorationSet;
          },
        },
      }),
    ];
  },
});

// ============================================================================
// HIDDEN STUDY-META LINES (Type · Difficulty · Source)
// ============================================================================

const studyMetaPluginKey = new PluginKey<SearchMatchRange[]>("folioStudyMeta");

function isStudyMetaBlock(node: ProseMirrorNode | null | undefined): boolean {
  return (
    node?.type.name === "paragraph" &&
    /(type|difficulty|source)\s*:/i.test(node.textContent) &&
    isStudyMetaParagraph(node.toJSON() as RichTextNode)
  );
}

function findStudyMetaBlocks(doc: ProseMirrorNode): SearchMatchRange[] {
  const ranges: SearchMatchRange[] = [];
  doc.descendants((node, pos) => {
    if (isStudyMetaBlock(node)) {
      ranges.push({ from: pos, to: pos + node.nodeSize });
    }
    return !node.isTextblock;
  });
  return ranges;
}

/**
 * Hides the Type / Difficulty / Source lines while a note is edited. They stay
 * in the document because Memorize reads them. A line shows again while the
 * cursor is inside it, so nothing is ever typed out of sight.
 */
export const HideStudyMetaExtension = Extension.create({
  name: "hideStudyMeta",

  addKeyboardShortcuts() {
    // Joining with a hidden line would bring it back mixed with other text, so
    // the cursor steps over it instead.
    const stepOver = (dir: -1 | 1) => () => {
      const { state, view } = this.editor;
      const { $from, empty } = state.selection;
      if (!empty || $from.depth === 0 || !$from.parent.isTextblock) return false;
      const atEdge =
        dir < 0
          ? $from.parentOffset === 0
          : $from.parentOffset === $from.parent.content.size;
      if (!atEdge) return false;
      const edge = dir < 0 ? $from.before() : $from.after();
      const $edge = state.doc.resolve(edge);
      const neighbour = dir < 0 ? $edge.nodeBefore : $edge.nodeAfter;
      if (!neighbour || !isStudyMetaBlock(neighbour)) return false;
      const target = TextSelection.findFrom(
        state.doc.resolve(edge + dir * neighbour.nodeSize),
        dir,
        true
      );
      if (target) view.dispatch(state.tr.setSelection(target).scrollIntoView());
      return true;
    };
    return { Backspace: stepOver(-1), Delete: stepOver(1) };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<SearchMatchRange[]>({
        key: studyMetaPluginKey,
        state: {
          init: (_config, state) => findStudyMetaBlocks(state.doc),
          apply: (tr, ranges) =>
            tr.docChanged ? findStudyMetaBlocks(tr.doc) : ranges,
        },
        props: {
          decorations: (state) => {
            const { empty, from } = state.selection;
            const hidden = (studyMetaPluginKey.getState(state) ?? []).filter(
              (range) => !(empty && from > range.from && from < range.to)
            );
            return DecorationSet.create(
              state.doc,
              hidden.map((range) =>
                Decoration.node(range.from, range.to, { class: "hidden" })
              )
            );
          },
        },
      }),
    ];
  },
});

// ============================================================================
// EXTENSION FACTORY FOR FOLIO RICH-TEXT EDITOR
// ============================================================================

export interface FolioExtensionOptions {
  placeholder?: string;
  enableCloze?: boolean;
  enableTables?: boolean;
  enableImages?: boolean;
  hideStudyMeta?: boolean;
  imageNodeView?: NodeViewRenderer;
}

export function createFolioExtensions(
  options: FolioExtensionOptions = {}
): Extensions {
  const {
    placeholder = "Start writing your notes...",
    enableCloze = false,
    enableTables = true,
    enableImages = true,
    hideStudyMeta = false,
    imageNodeView,
  } = options;

  const extensions: Extensions = [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      underline: {},
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: "noopener noreferrer nofollow",
          target: "_blank",
        },
        validate: (url) => isSafeUrl(url),
      },
    }),
    Subscript,
    Superscript,
    TextStyle,
    Color,
    FontSize,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder }),
    IndentExtension,
    CalloutExtension,
    ClozeExtension.configure({ enabled: enableCloze }),
    FindReplaceExtension,
  ];

  if (hideStudyMeta) {
    extensions.push(HideStudyMetaExtension);
  }

  if (enableTables) {
    extensions.push(
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell
    );
  }

  if (enableImages) {
    extensions.push(
      StudyImageExtension.configure({
        nodeView: imageNodeView,
      })
    );
  }

  return extensions;
}
