"use client";

import * as React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { slugifyHeading } from "@/lib/utils";

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export function extractMarkdownHeadings(markdown: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const usedIds = new Map<string, number>();
  const lines = markdown.split(/\r?\n/);
  let inCodeBlock = false;

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const match = /^(#{2,3})\s+(.+?)\s*#*$/.exec(line.trim());
    if (!match) continue;
    const level = match[1]!.length as 2 | 3;
    const rawText = match[2]!.replace(/[*_`~]/g, "").trim();
    const baseId = slugifyHeading(rawText) || "section";
    const seen = usedIds.get(baseId) ?? 0;
    usedIds.set(baseId, seen + 1);
    const id = seen === 0 ? baseId : `${baseId}-${seen}`;
    headings.push({ id, text: rawText, level });
  }

  return headings;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlightNodeText(
  node: React.ReactNode,
  query: string,
  counterRef: { current: number },
  activeMatchIndex: number
): React.ReactNode {
  if (!query || query.trim().length < 2) return node;
  const regex = new RegExp(`(${escapeRegExp(query.trim())})`, "gi");

  const process = (child: React.ReactNode): React.ReactNode => {
    if (typeof child === "string") {
      const parts = child.split(regex);
      if (parts.length === 1) return child;
      return parts.map((part, idx) => {
        if (idx % 2 === 1) {
          const hitIndex = counterRef.current++;
          const isActive = hitIndex === activeMatchIndex;
          return (
            <mark
              key={`hit-${hitIndex}`}
              data-search-hit={hitIndex}
              className={
                isActive ? "search-hit search-hit-active" : "search-hit"
              }
            >
              {part}
            </mark>
          );
        }
        return part;
      });
    }
    if (Array.isArray(child)) {
      return child.map((item, i) => (
        <React.Fragment key={i}>{process(item)}</React.Fragment>
      ));
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(child)) {
      if (child.props.children === undefined) return child;
      return React.cloneElement(child, {
        ...child.props,
        children: process(child.props.children),
      });
    }
    return child;
  };

  return process(node);
}

function safeUrlTransform(url: string): string {
  const trimmed = url.trim();
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("/")
  ) {
    return trimmed;
  }
  return "";
}

interface MarkdownReaderProps {
  content: string;
  searchQuery?: string;
  activeMatchIndex?: number;
  onMatchCountChange?: (count: number) => void;
}

export function MarkdownReader({
  content,
  searchQuery = "",
  activeMatchIndex = 0,
  onMatchCountChange,
}: MarkdownReaderProps) {
  const matchCount = React.useMemo(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return 0;
    const matches = content.match(new RegExp(escapeRegExp(trimmed), "gi"));
    return matches ? matches.length : 0;
  }, [content, searchQuery]);

  React.useEffect(() => {
    onMatchCountChange?.(matchCount);
  }, [matchCount, onMatchCountChange]);

  const headingIds = new Map<string, number>();
  const counterRef = { current: 0 };

  const getUniqueHeadingId = (children: React.ReactNode): string => {
    const extractText = (node: React.ReactNode): string => {
      if (typeof node === "string" || typeof node === "number") return String(node);
      if (Array.isArray(node)) return node.map(extractText).join("");
      if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
        return extractText(node.props.children);
      }
      return "";
    };
    const base = slugifyHeading(extractText(children)) || "section";
    const seen = headingIds.get(base) ?? 0;
    headingIds.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen}`;
  };

  const components: Components = {
    h2: ({ children }) => (
      <h2 id={getUniqueHeadingId(children)}>
        {highlightNodeText(children, searchQuery, counterRef, activeMatchIndex)}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 id={getUniqueHeadingId(children)}>
        {highlightNodeText(children, searchQuery, counterRef, activeMatchIndex)}
      </h3>
    ),
    p: ({ children }) => (
      <p>{highlightNodeText(children, searchQuery, counterRef, activeMatchIndex)}</p>
    ),
    li: ({ children }) => (
      <li>{highlightNodeText(children, searchQuery, counterRef, activeMatchIndex)}</li>
    ),
    blockquote: ({ children }) => <blockquote>{children}</blockquote>,
    td: ({ children }) => (
      <td>{highlightNodeText(children, searchQuery, counterRef, activeMatchIndex)}</td>
    ),
    th: ({ children }) => (
      <th>{highlightNodeText(children, searchQuery, counterRef, activeMatchIndex)}</th>
    ),
    table: ({ children }) => (
      <div className="table-wrap">
        <table>{children}</table>
      </div>
    ),
    a: ({ href, children }) => (
      <a
        href={href}
        target={href?.startsWith("http") ? "_blank" : undefined}
        rel={href?.startsWith("http") ? "noopener noreferrer" : undefined}
        className="text-brand-text underline underline-offset-4 hover:opacity-80"
      >
        {children}
      </a>
    ),
  };

  return (
    <article className="reviewer-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
        skipHtml
        components={components}
      >
        {content}
      </ReactMarkdown>
    </article>
  );
}
