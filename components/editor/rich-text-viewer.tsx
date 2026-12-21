"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookOpen,
  Info,
  Lightbulb,
} from "lucide-react";
import { useOptionalWorkspaceAuth } from "@/components/providers/workspace-provider";
import { StudyImageFigure } from "@/components/editor/study-image-figure";
import {
  isSafeUrl,
  sanitizeRichTextDoc,
  slugifyHeadingText,
} from "@/lib/rich-text/schema";
import { cn } from "@/lib/utils";
import type {
  CalloutTone,
  ImageAlignment,
  RichTextDoc,
  RichTextMark,
  RichTextNode,
} from "@/types/database";

interface RichTextViewerProps {
  doc: RichTextDoc | null | undefined;
  /** Optional explicit userId override (defaults to active workspace auth) */
  userId?: string;
  /** In-document search highlighting */
  searchQuery?: string;
  activeMatchIndex?: number;
  /** Cloze display controls for flashcard review */
  clozeMode?: "show" | "hidden" | "revealed";
  activeClozeGroup?: number;
  onRevealCloze?: () => void;
  interactiveImages?: boolean;
  /** A consistent, large image frame for flashcard faces and their previews. */
  imagePresentation?: "note" | "flashcard";
  /** Center answer faces without changing their saved editor formatting. */
  contentAlignment?: "center";
  className?: string;
}

function getCalloutIcon(tone: CalloutTone) {
  switch (tone) {
    case "tip":
      return Lightbulb;
    case "warning":
      return AlertTriangle;
    case "note":
      return BookOpen;
    case "info":
    default:
      return Info;
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function RichTextViewer({
  doc,
  userId: explicitUserId,
  searchQuery,
  activeMatchIndex = 0,
  clozeMode = "show",
  activeClozeGroup,
  onRevealCloze,
  interactiveImages = true,
  imagePresentation = "note",
  contentAlignment,
  className,
}: RichTextViewerProps) {
  const auth = useOptionalWorkspaceAuth();
  const userId = explicitUserId ?? auth?.userId ?? "";

  const safeDoc = React.useMemo(() => sanitizeRichTextDoc(doc), [doc]);

  const trimmedQuery = (searchQuery ?? "").trim();
  const searchRegex = React.useMemo(() => {
    if (trimmedQuery.length < 2) return null;
    return new RegExp(`(${escapeRegExp(trimmedQuery)})`, "gi");
  }, [trimmedQuery]);

  if (!safeDoc) return null;

  interface RenderCtx {
    usedHeadingIds: Map<string, number>;
    headingCounter: number;
    searchHitCounter: number;
  }

  const renderCtx: RenderCtx = {
    usedHeadingIds: new Map<string, number>(),
    headingCounter: 0,
    searchHitCounter: 0,
  };

  const renderHighlightedText = (
    text: string,
    keyPrefix: string,
    ctx: RenderCtx
  ): React.ReactNode => {
    if (!searchRegex) return text;
    const parts = text.split(searchRegex);
    if (parts.length === 1) return text;
    return parts.map((part, i) => {
      if (i % 2 === 1) {
        const hitIdx = ctx.searchHitCounter;
        ctx.searchHitCounter += 1;
        const isActive = hitIdx === activeMatchIndex;
        return (
          <mark
            key={`${keyPrefix}-hit-${i}`}
            data-search-hit={hitIdx}
            className={cn(
              "search-hit",
              isActive && "search-hit-active"
            )}
          >
            {part}
          </mark>
        );
      }
      return <React.Fragment key={`${keyPrefix}-txt-${i}`}>{part}</React.Fragment>;
    });
  };

  const applyMarks = (
    content: React.ReactNode,
    marks: RichTextMark[] | undefined,
    keyPrefix: string
  ): React.ReactNode => {
    if (!marks || marks.length === 0) return content;

    let current = content;

    for (let i = 0; i < marks.length; i += 1) {
      const mark = marks[i]!;
      const k = `${keyPrefix}-m-${i}`;

      switch (mark.type) {
        case "bold":
          current = <strong key={k}>{current}</strong>;
          break;
        case "italic":
          current = <em key={k}>{current}</em>;
          break;
        case "underline":
          current = <u key={k}>{current}</u>;
          break;
        case "strike":
          current = <s key={k}>{current}</s>;
          break;
        case "subscript":
          current = <sub key={k}>{current}</sub>;
          break;
        case "superscript":
          current = <sup key={k}>{current}</sup>;
          break;
        case "code":
          current = <code key={k}>{current}</code>;
          break;
        case "textStyle": {
          const style: React.CSSProperties = {};
          if (typeof mark.attrs?.color === "string") {
            style.color = mark.attrs.color;
          }
          if (typeof mark.attrs?.fontSize === "string") {
            style.fontSize = mark.attrs.fontSize;
          }
          current = (
            <span key={k} style={style}>
              {current}
            </span>
          );
          break;
        }
        case "highlight": {
          const color =
            typeof mark.attrs?.color === "string"
              ? mark.attrs.color
              : "#FEF08A";
          current = (
            <mark
              key={k}
              data-color={color}
              style={{ backgroundColor: color }}
            >
              {current}
            </mark>
          );
          break;
        }
        case "link": {
          const href =
            typeof mark.attrs?.href === "string" ? mark.attrs.href : "";
          if (isSafeUrl(href)) {
            current = (
              <a
                key={k}
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow"
              >
                {current}
              </a>
            );
          }
          break;
        }
        case "cloze": {
          const group = Number(mark.attrs?.group ?? 1);
          const hint =
            typeof mark.attrs?.hint === "string" && mark.attrs.hint.trim()
              ? mark.attrs.hint.trim()
              : null;
          const isTargetGroup =
            activeClozeGroup === undefined || activeClozeGroup === group;

          if (clozeMode === "hidden" && isTargetGroup) {
            current = (
              <button
                key={k}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRevealCloze?.();
                }}
                className="mx-0.5 inline-flex items-center rounded-lg border border-brand px-2 py-0.5 text-[0.92em] font-medium text-brand-text transition-[color,background-color,transform] duration-150 active:scale-[0.96] hover:bg-brand hover:text-brand-foreground cursor-pointer"
                aria-label={hint ? `Hidden cloze term, hint: ${hint}` : "Hidden cloze term"}
              >
                [{hint || `...`}]
              </button>
            );
          } else if (clozeMode === "revealed" && isTargetGroup) {
            current = (
              <span
                key={k}
                className="folio-cloze-revealed mx-0.5 inline-block rounded-lg border border-success/40 px-2 py-0.5 font-medium text-success-text"
              >
                {current}
              </span>
            );
          } else if (clozeMode === "show") {
            current = (
              <span
                key={k}
                data-cloze-group={group}
                className="folio-cloze-mark"
              >
                {current}
              </span>
            );
          }
          break;
        }
        default:
          break;
      }
    }

    return current;
  };

  const renderNode = (
    node: RichTextNode,
    key: string,
    ctx: RenderCtx
  ): React.ReactNode => {
    switch (node.type) {
      case "text": {
        const text = node.text ?? "";
        const rendered = renderHighlightedText(text, key, ctx);
        return applyMarks(rendered, node.marks, key);
      }

      case "hardBreak":
        return <br key={key} />;

      case "horizontalRule":
        return <hr key={key} />;

      case "paragraph": {
        const style: React.CSSProperties = {};
        if (contentAlignment) {
          style.textAlign = contentAlignment;
        } else if (typeof node.attrs?.textAlign === "string") {
          style.textAlign = node.attrs.textAlign as React.CSSProperties["textAlign"];
        }
        if (!contentAlignment && typeof node.attrs?.indent === "number" && node.attrs.indent > 0) {
          style.marginLeft = `${node.attrs.indent * 1.75}rem`;
        }
        const children = node.content?.map((c, idx) =>
          renderNode(c, `${key}-${idx}`, ctx)
        );
        return (
          <p key={key} style={style}>
            {children && children.length > 0 ? children : <br />}
          </p>
        );
      }

      case "heading": {
        const levelRaw = Number(node.attrs?.level ?? 2);
        const level = levelRaw === 1 || levelRaw === 2 || levelRaw === 3 ? levelRaw : 2;
        const plain = (node.content ?? [])
          .map((n) => (n.type === "text" ? n.text ?? "" : ""))
          .join("")
          .trim();
        // Counted like extractHeadingsFromRichDoc, so contents links match
        if (plain) ctx.headingCounter += 1;
        const base = slugifyHeadingText(plain) || `section-${ctx.headingCounter}`;
        const seen = ctx.usedHeadingIds.get(base) ?? 0;
        ctx.usedHeadingIds.set(base, seen + 1);
        const id = seen === 0 ? base : `${base}-${seen + 1}`;

        const style: React.CSSProperties = {};
        if (contentAlignment) {
          style.textAlign = contentAlignment;
        } else if (typeof node.attrs?.textAlign === "string") {
          style.textAlign = node.attrs.textAlign as React.CSSProperties["textAlign"];
        }
        if (!contentAlignment && typeof node.attrs?.indent === "number" && node.attrs.indent > 0) {
          style.marginLeft = `${node.attrs.indent * 1.75}rem`;
        }

        const children = node.content?.map((c, idx) =>
          renderNode(c, `${key}-${idx}`, ctx)
        );

        if (level === 1) {
          return (
            <h1 key={key} id={id} style={style}>
              {children}
            </h1>
          );
        }
        if (level === 3) {
          return (
            <h3 key={key} id={id} style={style}>
              {children}
            </h3>
          );
        }
        return (
          <h2 key={key} id={id} style={style}>
            {children}
          </h2>
        );
      }

      case "bulletList":
        return (
          <ul key={key}>
            {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
          </ul>
        );

      case "orderedList":
        return (
          <ol
            key={key}
            start={
              typeof node.attrs?.start === "number" ? node.attrs.start : undefined
            }
          >
            {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
          </ol>
        );

      case "listItem":
        return (
          <li key={key}>
            {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
          </li>
        );

      case "taskList":
        return (
          <ul key={key} data-type="taskList">
            {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
          </ul>
        );

      case "taskItem": {
        const checked = Boolean(node.attrs?.checked);
        return (
          <li key={key} data-checked={checked ? "true" : "false"}>
            <label>
              <input
                type="checkbox"
                checked={checked}
                readOnly
                tabIndex={-1}
                aria-disabled="true"
                aria-label="Checklist item"
              />
            </label>
            <div>
              {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
            </div>
          </li>
        );
      }

      case "blockquote":
        return (
          <blockquote key={key}>
            {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
          </blockquote>
        );

      case "callout": {
        const tone = (node.attrs?.tone as CalloutTone) || "info";
        const Icon = getCalloutIcon(tone);
        return (
          <div key={key} data-callout="" data-callout-tone={tone} className="folio-callout">
            <div className="flex items-start gap-3">
              <Icon
                className="mt-1 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
              </div>
            </div>
          </div>
        );
      }

      case "codeBlock": {
        const codeText = (node.content ?? [])
          .map((c) => (c.type === "text" ? c.text ?? "" : ""))
          .join("");
        return (
          <pre key={key}>
            <code>{codeText}</code>
          </pre>
        );
      }

      case "table": {
        const rows = node.content ?? [];
        const hasHeaderRow =
          rows[0]?.content?.every((cell) => cell.type === "tableHeader") ?? false;
        const headRows = hasHeaderRow ? rows.slice(0, 1) : [];
        const bodyRows = hasHeaderRow ? rows.slice(1) : rows;

        return (
          <div key={key} className="table-wrap">
            <table>
              {headRows.length > 0 ? (
                <thead>
                  {headRows.map((row, rIdx) =>
                    renderNode(row, `${key}-th-${rIdx}`, ctx)
                  )}
                </thead>
              ) : null}
              <tbody>
                {bodyRows.map((row, rIdx) =>
                  renderNode(row, `${key}-tb-${rIdx}`, ctx)
                )}
              </tbody>
            </table>
          </div>
        );
      }

      case "tableRow":
        return (
          <tr key={key}>
            {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
          </tr>
        );

      case "tableHeader":
        return (
          <th
            key={key}
            colSpan={
              typeof node.attrs?.colspan === "number"
                ? node.attrs.colspan
                : undefined
            }
            rowSpan={
              typeof node.attrs?.rowspan === "number"
                ? node.attrs.rowspan
                : undefined
            }
          >
            {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
          </th>
        );

      case "tableCell":
        return (
          <td
            key={key}
            colSpan={
              typeof node.attrs?.colspan === "number"
                ? node.attrs.colspan
                : undefined
            }
            rowSpan={
              typeof node.attrs?.rowspan === "number"
                ? node.attrs.rowspan
                : undefined
            }
          >
            {node.content?.map((c, idx) => renderNode(c, `${key}-${idx}`, ctx))}
          </td>
        );

      case "studyImage": {
        const isFlashcardImage = imagePresentation === "flashcard";
        const imageId =
          typeof node.attrs?.imageId === "string" ? node.attrs.imageId : "";
        if (!imageId) return null;
        return (
          <StudyImageFigure
            key={key}
            userId={userId}
            imageId={imageId}
            widthPercent={isFlashcardImage ? 100 : Number(node.attrs?.widthPercent ?? 100)}
            align={isFlashcardImage ? "center" : (node.attrs?.align as ImageAlignment) || "center"}
            wrap={!isFlashcardImage && node.attrs?.wrap === true}
            breakBefore={!isFlashcardImage && node.attrs?.breakBefore === true}
            offsetX={isFlashcardImage ? 0 : Number(node.attrs?.offsetX ?? 0)}
            offsetY={isFlashcardImage ? 0 : Number(node.attrs?.offsetY ?? 0)}
            caption={typeof node.attrs?.caption === "string" ? node.attrs.caption : ""}
            alt={typeof node.attrs?.alt === "string" ? node.attrs.alt : ""}
            interactive={interactiveImages}
            presentation={imagePresentation}
          />
        );
      }

      default:
        return null;
    }
  };

  return (
    <div data-readonly="true" className={cn("reviewer-prose break-words", imagePresentation === "flashcard" && "folio-flashcard-content", contentAlignment === "center" && "text-center", className)}>
      {safeDoc.content.map((node, idx) => renderNode(node, `n-${idx}`, renderCtx))}
    </div>
  );
}
